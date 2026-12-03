"""Train field heads, optionally updating upper layers or all RBT3 parameters."""
import argparse
from collections import Counter
import json
from pathlib import Path
import random

import numpy as np
import torch
from torch.nn import functional as F

# Import shared helpers before heads inserts the prior experiment into sys.path.
from features import sha
from heads import EXTRA, MODE, Model, TYPES


def targets(chunk,width,mode,device):
    field=torch.zeros((len(chunk),len(TYPES),width,width),dtype=torch.bool,device=device)
    links_a=torch.zeros_like(field) if "linker" in mode else None
    links_b=torch.zeros_like(field) if "linker" in mode else None
    valid=torch.zeros((len(chunk),width),dtype=torch.bool,device=device)
    tag=torch.full((len(chunk),width),-100,dtype=torch.long,device=device)
    bio=mode in ("bio","bioes")
    scale=2 if mode=="bio" else 4
    for j,row in enumerate(chunk):
        n=len(row["ids"])
        valid[j,1:n-1]=True
        tag[j,1:n-1]=0
        frames=row["frames"]
        for f_no,(s,e,owner,shared,role,fields) in enumerate(frames):
            for name,u,v in fields:
                if u>v:
                    continue
                typ=TYPES.index(name)
                field[j,typ,u,v]=True
                if links_a is not None and s is not None and e is not None and not row["fieldOnly"]:
                    parent=frames[owner] if owner is not None and role in ("requirement","shared_object") else (s,e)
                    if parent[0] is not None and parent[1] is not None:
                        links_a[j,typ,parent[0],u]=True
                        links_b[j,typ,parent[1],v]=True
                if bio:
                    base=1+scale*typ
                    if mode=="bioes":
                        if u==v:
                            tag[j,u]=base+3
                        else:
                            tag[j,u:v+1]=base+1
                            tag[j,u]=base
                            tag[j,v]=base+2
                    else:
                        tag[j,u:v+1]=base+1
                        tag[j,u]=base
            if links_a is not None and shared and owner is not None and s is not None and e is not None:
                for name,u,v in frames[owner][-1]:
                    if name=="time":
                        links_a[j,TYPES.index("time"),s,u]=True
                        links_b[j,TYPES.index("time"),e,v]=True
    mask=valid[:,None,:,None]&valid[:,None,None,:]
    tri=torch.ones((width,width),dtype=torch.bool,device=device).triu()
    return field,tag,valid,mask,tri,links_a,links_b


def balanced(logits,gold,valid):
    # Stable multi-label logsumexp with an added zero class, as in GlobalPointer.
    wider=logits.float().flatten(2)
    gold=gold.flatten(2)
    keep=valid.expand_as(logits).flatten(2)
    neg=wider.masked_fill(~keep|gold,-1e4)
    pos=(-wider).masked_fill(~keep|~gold,-1e4)
    zeros=torch.zeros_like(wider[...,:1])
    return (torch.logsumexp(torch.cat((zeros,neg),dim=-1),dim=-1)
            +torch.logsumexp(torch.cat((zeros,pos),dim=-1),dim=-1)).mean()


def objective(out,chunk,mode,focus=False):
    width=out[0].shape[1] if mode in ("bio","bioes","edges") else out[0].shape[-1]
    labels,tag,valid,mask,tri,link_a,link_b=targets(chunk,width,mode,out[0].device)
    if mode in ("bio","bioes"):
        weights=out[0].new_ones(out[0].shape[-1]); weights[0]=.45
        return F.cross_entropy(out[0].transpose(1,2),tag,weight=weights,ignore_index=-100)
    if mode=="edges":
        start,end=labels.any(-1),labels.any(-2)
        return .5*(balanced(out[0].transpose(1,2).unsqueeze(-1),start.unsqueeze(-1),valid[:,None,:,None])+
                   balanced(out[1].transpose(1,2).unsqueeze(-1),end.unsqueeze(-1),valid[:,None,:,None]))
    loss=balanced(out[0],labels,mask&tri)
    if focus:
        condition=TYPES.index("condition")
        shape=slice(condition,condition+1)
        loss=loss+balanced(out[0][:,shape],labels[:,shape],mask&tri)
    if link_a is not None:
        supervised=torch.tensor([not r["fieldOnly"] for r in chunk],device=out[0].device)[:,None,None,None]
        loss=loss+.32*(balanced(out[1],link_a,mask&supervised)+balanced(out[2],link_b,mask&supervised))
    return loss


def batches(data,n,rng):
    data=list(data)
    if rng is not None:
        rng.shuffle(data)
    groups=[]
    for i in range(0,len(data),n*6):
        chunk=sorted(data[i:i+n*6],key=lambda r:len(r["ids"]))
        groups.extend(chunk[j:j+n] for j in range(0,len(chunk),n))
    if rng is not None:
        rng.shuffle(groups)
    return groups


def forward(model,chunk,device,live):
    width=max(len(r["ids"]) for r in chunk)
    hidden=torch.zeros((len(chunk),width,model.enc.config.hidden_size),device=device)
    if not live:
        for j,r in enumerate(chunk):
            hidden[j,:len(r["ids"])]=r["hidden"].to(device=device,dtype=torch.float32)
        return model.new(hidden),None
    ids=torch.tensor([r["ids"]+[0]*(width-len(r["ids"])) for r in chunk],device=device)
    mask=ids.ne(0)
    out=model(ids,mask.long(),torch.zeros_like(ids))
    with torch.no_grad():
        for j,r in enumerate(chunk):
            hidden[j,:len(r["ids"])]=r["hidden"].to(device=device,dtype=torch.float32)
        ref=[model.bound(hidden),model.struct(hidden),model.field(hidden),model.shared(hidden)]
    old_loss=sum(F.kl_div(F.log_softmax(out[k][mask],dim=-1),F.softmax(x[mask],dim=-1),reduction="batchmean")
                 for k,x in zip((2,3,4,5),ref))
    return out[9:],old_loss


def decode_tags(indices,mode):
    scale=2 if mode=="bio" else 4
    current=None
    for i,label in enumerate([*indices,0]):
        rest=(label-1)%scale if label else -1
        cat=(label-1)//scale if label else -1
        if current and (cat!=current[0] or rest!=1):
            if mode=="bioes" and cat==current[0] and rest==2:
                yield current[0],current[1],i
                current=None
                continue
            if mode=="bio":
                yield current[0],current[1],i-1
            current=None
        if rest==3:
            yield cat,i,i
        elif rest==0 or (mode=="bio" and rest==1 and current is None):
            current=(cat,i)


def raw_spans(handler,out,i,n):
    if handler in ("bio","bioes"):
        pred=out[0][i,:n].argmax(-1).tolist()
        pred[0]=pred[-1]=0
        return [(a,b,c,1.) for a,b,c in decode_tags(pred,handler)]
    if handler=="edges":
        s,e=[x[i,1:n-1].transpose(0,1) for x in out]
        ranges=[]
        for a in range(len(TYPES)):
            for u in (s[a]>-1).nonzero().flatten().tolist():
                same=(e[a,u:u+30]>-1).nonzero().flatten()
                if len(same):
                    v=u+int(same[0])
                    ranges.append((a,u+1,v+1,float((s[a,u]+e[a,v])/2)))
        return ranges
    grid=out[0][i,:,1:n-1,1:n-1]
    valid=torch.ones_like(grid,dtype=torch.bool).triu()&torch.ones_like(grid,dtype=torch.bool).tril(40)
    coords=((grid>-3.)&valid).nonzero()
    return [(int(a),int(b)+1,int(c)+1,float(grid[a,b,c])) for a,b,c in coords]


@torch.no_grad()
def evaluate(model,dev,mode,device,live):
    model.eval()
    counts={t:Counter() for t in ((0.,) if mode in ("bio","bioes") else (-2.,-1.,0.,1.,2.))}
    links=Counter()
    for chunk in batches(dev,12,None):
        out,_=forward(model,chunk,device,live)
        for i,row in enumerate(chunk):
            labels={(TYPES.index(k),s,e) for f in row["frames"] for k,s,e in f[-1] if s<=e}
            candidates=raw_spans(mode,out,i,len(row["ids"]))
            if "linker" in mode:
                for s,e,parent,shared,role,fields in row["frames"]:
                    if s is None or e is None:
                        continue
                    for kind,u,v in fields:
                        if parent is not None and role in ("requirement","shared_object"):
                            s,e=row["frames"][parent][:2]
                            if s is None or e is None:
                                break
                        k=TYPES.index(kind)
                        links["n"]+=1
                        links["hits"]+=int(float(out[1][i,k,s,u])>0 and float(out[2][i,k,e,v])>0)
            for threshold,stats in counts.items():
                selected={(a,b,c) for a,b,c,value in candidates if value>=threshold}
                hits=selected&labels
                stats.update(tp=len(hits),fp=len(selected-labels),fn=len(labels-selected),
                             conditions=sum(a==6 for a,b,c in hits),condTotal=sum(a==6 for a,b,c in labels))
    scored={t:{**v,"fieldF1":2*v["tp"]/max(1,2*v["tp"]+v["fp"]+v["fn"])} for t,v in counts.items()}
    choice=max(scored,key=lambda t:scored[t]["fieldF1"]+.12*scored[t]["conditions"]/max(1,scored[t]["condTotal"]))
    return dict(threshold=choice,**scored[choice],ownerGivenGold=dict(links))


def checkpoint(path,value):
    tmp=path.with_suffix(".tmp")
    torch.save(value,tmp)
    tmp.replace(path)


def main():
    p=argparse.ArgumentParser()
    for name in ("base","cache","out"):
        p.add_argument(name,type=Path)
    p.add_argument("--mode",choices=MODE,required=True)
    p.add_argument("--groups",type=int,default=1000)
    p.add_argument("--epochs",type=int,default=5)
    p.add_argument("--batch",type=int,default=12)
    p.add_argument("--steps",type=int,default=0)
    p.add_argument("--threads",type=int,default=1)
    p.add_argument("--seed",type=int,default=1910)
    p.add_argument("--tune",choices=("frozen","partial","full"),default="frozen")
    p.add_argument("--device",choices=("cpu","mps"),default="cpu")
    p.add_argument("--focus",action="store_true")
    p.add_argument("--resume",type=Path)
    a=p.parse_args()
    torch.manual_seed(a.seed); torch.set_num_threads(a.threads)
    device=torch.device(a.device)
    if a.device=="mps" and not torch.backends.mps.is_available():
        p.error("MPS unavailable")
    rng=random.Random(a.seed)
    rc=torch.load(a.cache,map_location="cpu",weights_only=True,mmap=True)
    parent=torch.load(a.base,map_location="cpu",weights_only=True,mmap=True)
    if sha(a.base)!=rc["lineage"]["checkpoint"]:
        raise ValueError("Cached encoder lineage differs")
    model=Model(parent["config"],a.mode)
    init=model.load_state_dict(parent["state_dict"],strict=False)
    if init.unexpected_keys or set(init.missing_keys)!={"new."+key for key in model.new.state_dict()}:
        raise ValueError("Previous RBT3 tensors did not load exactly")
    if a.mode in ("bio","bioes"):
        stride=2 if a.mode=="bio" else 4
        with torch.no_grad():
            model.new.tags.weight[0].copy_(model.field.weight[0])
            model.new.tags.bias[0].copy_(model.field.bias[0])
            for j in range(8):
                for k in range(stride):
                    initial=1+j*2+(k%2)
                    model.new.tags.weight[1+j*stride+k].copy_(model.field.weight[initial])
                    model.new.tags.bias[1+j*stride+k].copy_(model.field.bias[initial])
    a.out.mkdir(parents=True,exist_ok=True)
    model.to(device)
    live=a.tune!="frozen"
    for name,value in model.named_parameters():
        value.requires_grad_(name.startswith("new.") or (name.startswith("enc.") and live and
                             (a.tune=="full" or name.startswith("enc.encoder.layer.2."))))
    params=[{"params":list(model.new.parameters()),"lr":.002 if not live else .0004}]
    if live:
        for key in ("embeddings","encoder.layer.0","encoder.layer.1","encoder.layer.2"):
            layer=[p for n,p in model.named_parameters() if n.startswith("enc."+key+".") and p.requires_grad]
            if layer:
                params.append({"params":layer,"lr": {"embeddings":1.5e-6,"encoder.layer.0":2.5e-6,
                               "encoder.layer.1":4e-6,"encoder.layer.2":7e-6}[key]})
    opt=torch.optim.AdamW(params)
    sched=torch.optim.lr_scheduler.CosineAnnealingLR(opt,a.epochs,eta_min=1e-7)
    data=rc["examples"]
    dev=[r for r in data if r["split"]=="dev"]
    train=[r for r in data if r["split"]=="train" and (not r["group"].startswith("r10-sim-")
           or int(r["group"].split("-")[-1])<=max(0,a.groups-327))]
    if len({r["group"] for r in train})!=a.groups:
        raise ValueError("Group budget missing from cache")
    transfer=[r for r in data if r["split"]=="transfer"]
    if a.mode.startswith("ud-") and not transfer:
        raise ValueError("Licensed UD transfer examples required")
    if a.mode.startswith("ud-") and not a.resume:
        model.train()
        for chunk in batches(transfer,a.batch,rng):
            opt.zero_grad(set_to_none=True)
            out,_=forward(model,chunk,device,live)
            objective(out,chunk,a.mode).backward()
            opt.step()
    recipe={k:v for k,v in vars(a).items() if not isinstance(v,Path) and k!="resume"}
    recipe.update(rc["lineage"],trainingMessages=len(train),transferMessages=len(transfer) if a.mode.startswith("ud-") else 0)
    curves=[]; best=-1.; best_epoch=0; start=1
    if a.resume:
        resume=torch.load(a.resume,map_location="cpu",weights_only=True)
        if {**recipe,"focus":a.focus}!={**resume["recipe"],"focus":resume["recipe"].get("focus",False)}:
            raise ValueError("Resume requires the same lineage, data and optimization configuration")
        model.load_state_dict({**parent["state_dict"],**resume["state_dict"]},strict=True)
        opt.load_state_dict(resume["optimizer"])
        sched.load_state_dict(resume["scheduler"])
        rng.setstate(resume["pythonRng"])
        torch.set_rng_state(resume["torchRng"])
        if "mpsRng" in resume:
            torch.mps.set_rng_state(resume["mpsRng"])
        curves=resume["curves"]
        best_epoch=resume["bestEpoch"]
        best=curves[best_epoch-1]["score"]
        start=resume["epoch"]+1
        if not (a.out/"best.pt").exists():
            if resume["epoch"]!=best_epoch:
                raise ValueError("Copy the matching best.pt to the run directory")
            checkpoint(a.out/"best.pt",resume)
    for ep in range(start,a.epochs+1):
        model.train()
        sums=[]
        current=train
        if a.focus:
            hard=[row for row in train if not row["group"].startswith("r10-sim-") and
                  any(any(name in ("condition","negative","exemption") for name,_,_ in f[-1])
                      for f in row["frames"])]
            current=current+hard+hard
        for chunk in batches(current,a.batch,rng)[:a.steps or None]:
            opt.zero_grad(set_to_none=True)
            out,kl=forward(model,chunk,device,live)
            loss=objective(out,chunk,a.mode,a.focus)
            if kl is not None:
                loss=loss+.3*kl
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.new.parameters(),2.)
            opt.step()
            sums.append(float(loss.detach()))
        dev_result=evaluate(model,dev,a.mode,device,live)
        value=dev_result["fieldF1"]+.12*dev_result["conditions"]/max(1,dev_result["condTotal"])
        log=dict(epoch=ep,trainLoss=float(np.mean(sums)),steps=len(sums),score=value,dev=dev_result)
        curves.append(log)
        print(json.dumps(log),flush=True)
        sched.step()
        improved=value>best+1e-5
        if improved:
            best,best_epoch=value,ep
        # Frozen inherited tensors are restored losslessly from the exact parent SHA.
        state={k:v for k,v in model.state_dict().items() if live or k.startswith("new.")}
        state=dict(state_dict=state, config=parent["config"], recipe=recipe, optimizer=opt.state_dict(), scheduler=sched.state_dict(),
                   torchRng=torch.get_rng_state(), pythonRng=rng.getstate(), curves=curves,bestEpoch=best_epoch,epoch=ep,
                   selection=dev_result)
        if device.type=="mps":
            state["mpsRng"]=torch.mps.get_rng_state()
        if improved:
            checkpoint(a.out/"best.pt",state)
        checkpoint(a.out/"last.pt",state)
        if ep-best_epoch>=2:
            break
    (a.out/"report.json").write_text(json.dumps(dict(recipe=recipe,curves=curves,bestEpoch=best_epoch),indent=2)+"\n")


if __name__=="__main__":
    main()
