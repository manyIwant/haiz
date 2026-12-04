"""Train a joint conditional-span and condition-to-action link head with a frozen R9 encoder."""
import argparse
from collections import Counter
from copy import deepcopy
import json
import math
from pathlib import Path
import random
import time

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F
import transformers

from conditional_proposals import (
    SEED, TASK, TYPES, BertTokenizerFast, Student, boundaries, candidate_spans, conditional_tasks,
    coverage, digest, encode, evaluate, inside, key, overlaps, rows, select,
)

WIDTH=80
LINK_DIM=32
FLOOR=.035
THRESHOLDS=[i/100 for i in range(13,86,3)]


class ConditionLinker(nn.Module):
    def __init__(self,input_size):
        super().__init__()
        self.projection=nn.Sequential(nn.LayerNorm(input_size),nn.Linear(input_size,WIDTH),nn.GELU(),nn.Dropout(.12))
        self.boundaries=nn.Linear(WIDTH,len(TYPES)*2)
        self.condition=nn.Linear(WIDTH,LINK_DIM)
        self.action=nn.Linear(WIDTH,LINK_DIM)
        self.pair=nn.Bilinear(LINK_DIM,LINK_DIM,1)
        self.pair.bias.data.fill_(-4.0)

    def forward(self,features):
        encoded=self.projection(features)
        condition,action=self.condition(encoded),self.action(encoded)
        # Bilinear form without constructing a repeated token-by-token feature tensor.
        links=(condition@self.pair.weight[0])@action.transpose(-1,-2)/LINK_DIM**.5+self.pair.bias
        return self.boundaries(encoded),links


def targets(row,context):
    offsets=context["offsets"]
    spans=[list({value[side] for value in boundaries(row,role)}) for role in TYPES for side in range(2)]
    boundary=np.stack([np.isin(offsets[:,i%2],gold) for i,gold in enumerate(spans)],axis=-1)
    condition=boundary[:,2]
    action=boundary[:,4]
    # Negative link supervision includes plausible condition/action starts from different tasks.
    cross=condition[:,None]|action[None,:]
    pairs=np.zeros((len(offsets),len(offsets)),dtype=bool)
    for task in conditional_tasks(row):
        starts={f["s"] for f in task["fields"] if f["type"]=="condition"}
        ends={f["s"] for f in task["fields"] if f["type"]=="action"}
        pairs|=np.isin(offsets[:,0],list(starts))[:,None]&np.isin(offsets[:,0],list(ends))[None,:]
    return {**context,"y":boundary,"pairs":pairs,"cross":cross}


def batched(batch):
    count=len(batch)
    n=max(len(x["features"]) for x in batch)
    h=batch[0]["features"].shape[-1]
    hidden=torch.zeros(count,n,h)
    mask=torch.zeros(count,n,dtype=torch.bool)
    boundary=torch.zeros(count,n,2*len(TYPES))
    pairs=torch.zeros(count,n,n)
    weights=torch.zeros(count,n,n)
    for i,current in enumerate(batch):
        length=len(current["features"])
        hidden[i,:length]=torch.from_numpy(current["features"])
        mask[i,:length]=True
        boundary[i,:length]=torch.from_numpy(current["y"])
        pairs[i,:length,:length]=torch.from_numpy(current["pairs"])
        # Edge negatives close to a plausible anchor are much more informative than background pairs.
        weights[i,:length,:length]=torch.from_numpy(np.where(current["cross"],1.,.04))
    return hidden,mask,boundary,pairs,weights


def score_proposals(row,context,boundary,relations,mode):
    text=row["text"]
    pools=[]
    for i,(kind,maximum,limit) in enumerate(zip(TYPES,(120,48,20),(64,56,56),strict=True)):
        pools.append(candidate_spans(text,context,kind,maximum,FLOOR,boundary[:,2*i],boundary[:,2*i+1])[:limit])
    tasks,conditions,actions=pools
    start={int(offset[0]):i for i,offset in enumerate(context["offsets"])}
    candidates=[]
    for task in tasks:
        for cond in [c for c in conditions if inside(c,task)][:6]:
            for action in [a for a in actions if inside(a,task) and not overlaps(a,cond)][:5]:
                edge=float(relations[start[cond["s"]],start[action["s"]]])
                prior=float((task["score"]**2*cond["score"]*action["score"])**.25)
                gap=max(action["s"]-cond["e"],cond["s"]-action["e"],0)
                joint=prior
                if mode=="linked":
                    joint*= (.15+.85*edge)**.45
                elif mode=="near":
                    joint*=math.exp(-gap/18.)
                candidates.append({**task,"condition":cond,"action":action,"edge":edge,
                                   "spanScore":prior,"score":float(joint)})
    return sorted(candidates,key=lambda p:-p["score"])


@torch.inference_mode()
def infer(head,data,cache,modes=("linked","spans")):
    head.eval()
    pairs={name:[] for name in modes}
    for row,context in zip(data,cache,strict=True):
        logits,relations=head(torch.from_numpy(context["features"])[None])
        boundary=logits[0].sigmoid().numpy()
        edges=relations[0].sigmoid().numpy()
        for name in pairs:
            pairs[name].append(score_proposals(row,context,boundary,edges,name))
    return pairs


def calibrate(data,candidates):
    grid=[(candidate,evaluate(data,candidates,candidate)) for candidate in THRESHOLDS]
    allowed=[(t,m) for t,m in grid if m["tp"]>=2 and m["fp"]*2<=m["tp"]]
    if not allowed:
        return 1.,evaluate(data,candidates,1.)
    return max(allowed,key=lambda x:(x[1]["exactcondition"],x[1]["tp"],
                                     x[1]["exactSpan"],-x[1]["fp"],x[0]))


def check_split(train_data,dev_data,suites):
    if not train_data or not dev_data or {r["group"] for r in train_data}&{r["group"] for r in dev_data}:
        raise ValueError("Training and calibration must use separate scenario groups")
    used={key(r["text"]) for r in train_data+dev_data}
    for name,path in suites:
        if used&{key(r["text"]) for r in rows(Path(path))}:
            raise ValueError(f"Frozen evaluation {name} overlaps training or development")


def evaluation(encoder,tokenizer,head,suites,dev,modes):
    result={}
    for name,file in suites:
        path=Path(file)
        data=rows(path)
        plans=infer(head,data,encode(encoder,tokenizer,data),modes)
        variants={}
        for mode,predictions in plans.items():
            threshold=dev[mode][0]
            variants[mode]={"threshold":threshold,"stats":evaluate(data,predictions,threshold),
                "oracleCoverage":coverage(data,predictions),
                "messages":[{"id":r["id"],"text":r["text"],"proposals":select(p,threshold),"top":p[:3]}
                            for r,p in zip(data,predictions,strict=True)]}
        result[name]={"hash":digest(path),"variants":variants}
    return result


def run(args):
    checkpoint_sha=digest(args.checkpoint)
    if checkpoint_sha!=args.checkpoint_sha:
        raise ValueError("Original full R9 checkpoint checksum differs")
    torch.manual_seed(SEED)
    rng=random.Random(SEED)
    vocab_sha=digest(args.vocab)
    parent=torch.load(args.checkpoint,map_location="cpu",weights_only=True)
    encoder=Student(True,parent["config"]).eval()
    encoder.load_state_dict(parent["state_dict"],strict=True)
    tokenizer=BertTokenizerFast(vocab_file=str(args.vocab),do_lower_case=True)
    data=rows(args.training)
    train_data=[r for r in data if r["split"]=="train"]
    dev_data=[r for r in data if r["split"]=="dev"]
    check_split(train_data,dev_data,args.suite)
    train_cache=[targets(row,features) for row,features in zip(train_data,encode(encoder,tokenizer,train_data),strict=True)]
    counts=np.sum([item["y"].sum(axis=0) for item in train_cache],axis=0)
    link_count=sum(int(item["pairs"].sum()) for item in train_cache)
    if not counts.all() or not link_count:
        raise ValueError("Every boundary channel and relation head needs positive examples")
    dev_cache=encode(encoder,tokenizer,dev_data)
    input_size=train_cache[0]["features"].shape[-1]
    head=ConditionLinker(input_size)
    optimizer=torch.optim.AdamW(head.parameters(),lr=.0014,weight_decay=.04)
    scheduler=torch.optim.lr_scheduler.CosineAnnealingLR(optimizer,T_max=args.epochs,eta_min=.00016)
    args.output.mkdir(parents=True,exist_ok=True)
    metadata={"seed":SEED,"trainingSha256":digest(args.training),"trainingMessages":len(train_data),
              "devMessages":len(dev_data),"checkpointSha256":checkpoint_sha,"vocabSha256":vocab_sha,
              "torch":str(torch.__version__),"transformers":transformers.__version__,"inputSize":input_size,
              "parameterCount":sum(p.numel() for p in head.parameters()),"linkLossWeight":args.link_loss,
              "positiveBoundaries":counts.tolist(),"positiveLinks":link_count,
              "epochs":args.epochs,"patience":args.patience}
    indices=list(range(len(train_cache)))
    logs=[]
    best=None
    best_rank=(-1,)
    for epoch in range(1,args.epochs+1):
        head.train()
        rng.shuffle(indices)
        losses=Counter()
        for start in range(0,len(indices),24):
            features,mask,boundary,pairs,weights=batched([train_cache[i] for i in indices[start:start+24]])
            optimizer.zero_grad(set_to_none=True)
            logits,linked=head(features)
            terms=F.binary_cross_entropy_with_logits(logits[mask],boundary[mask],pos_weight=torch.full((6,),9.))
            edge=F.binary_cross_entropy_with_logits(linked,pairs,weight=weights,pos_weight=torch.tensor(12.),
                                                   reduction="sum")/weights.sum().clamp_min(1)
            loss=terms+args.link_loss*edge
            loss.backward()
            torch.nn.utils.clip_grad_norm_(head.parameters(),3)
            optimizer.step()
            losses.update(boundary=float(terms.detach()),links=float(edge.detach()),batches=1)
        scheduler.step()
        naive=infer(head,dev_data,dev_cache)
        dev={name:calibrate(dev_data,candidates) for name,candidates in naive.items()}
        th,metrics=dev["linked" if args.link_loss else "spans"]
        rank=(metrics["exactcondition"],metrics["tp"],metrics["exactSpan"],-metrics["fp"])
        epoch_log={"epoch":epoch,"dev":dev,"loss":{k:v/losses["batches"] for k,v in losses.items() if k!="batches"},
                   "lr":scheduler.get_last_lr()[0]}
        logs.append(epoch_log)
        print(json.dumps(epoch_log,ensure_ascii=False),flush=True)
        if rank>best_rank:
            best_rank=rank
            best={"model":deepcopy(head.state_dict()),"optimizer":deepcopy(optimizer.state_dict()),
                  "scheduler":scheduler.state_dict(),"torchRng":torch.get_rng_state(),"pythonRng":rng.getstate(),
                  "epoch":epoch,"dev":dev,"metadata":metadata}
            torch.save(best,args.output/"best.pt")
        if epoch-best["epoch"]>=args.patience:
            break
    head.load_state_dict(best["model"])
    report={"metadata":metadata,"trainingLogs":logs,"epoch":best["epoch"],
            "eval":evaluation(encoder,tokenizer,head,args.suite,best["dev"],("linked","spans"))}
    report["seconds"]=time.monotonic()-args.started
    (args.output/"results.json").write_text(json.dumps(report,ensure_ascii=False,separators=(",",":"))+"\n")
    print(json.dumps({name:{mode:stats["stats"] for mode,stats in suite["variants"].items()}
                      for name,suite in report["eval"].items()},ensure_ascii=False,indent=2))


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkpoint",type=Path)
    parser.add_argument("vocab",type=Path)
    parser.add_argument("training",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("--checkpoint-sha",required=True)
    parser.add_argument("--suite",nargs=2,action="append",required=True)
    parser.add_argument("--epochs",type=int,default=18)
    parser.add_argument("--patience",type=int,default=5)
    parser.add_argument("--link-loss",type=float,default=.65)
    args=parser.parse_args()
    args.started=time.monotonic()
    run(args)
