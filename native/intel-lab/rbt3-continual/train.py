"""Continue the complete R8 RBT3 checkpoint and save resumable epoch snapshots."""
import argparse
import json
import math
from collections import Counter
from pathlib import Path
import platform
import random
import sys
import time

import numpy as np
import torch
from torch.nn import functional as F
from transformers import BertTokenizerFast

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "exp4-continuation"))
from model import FIELDS, INPUTS, REL, Student
from recover import session, sha
from train import (ROLE_MAP, caches_teacher, ce, evaluate, forward_rows, kl,
                   notification, pad, pair, rows, select_pairs)


def metrics(model, data, device):
    output = forward_rows(model, data, device)
    result = evaluate(output, data, threshold=.35)
    expected, predicted, correct = Counter(), Counter(), Counter()
    parents = [0, 0]
    for prediction, row in zip(output, data):
        gold = spans(row["field"])
        available = spans(np.where(np.array(row["field"]) >= 0, prediction[4].argmax(-1), 0))
        expected.update(p[0] for p in gold)
        predicted.update(p[0] for p in available)
        correct.update(p[0] for p in gold & available)
        for i, anchor in enumerate(row["parent"]):
            if anchor < 0:
                continue
            choices = [j for j in range(i) if row["anchor"][j] == 1]
            parents[0] += int(max(choices, key=lambda j: np.dot(prediction[6][i], prediction[7][j])) == anchor)
            parents[1] += 1
    result["exactFieldF1"] = round(2*sum(correct.values())/max(1,sum(expected.values())+sum(predicted.values())), 6)
    result["exactConditions"] = [correct[6],expected[6]]
    result["oracleAnchorParent"] = parents
    return result


def spans(labels):
    out = set()
    kind = start = None
    for i, value in enumerate([*labels, 0]):
        nxt = (value-1)//2 if value > 0 else None
        if kind is not None and (nxt != kind or value % 2):
            out.add((kind,start,i))
            kind = None
        if kind is None and nxt is not None:
            kind,start = nxt,i
    return out


CONDITION_ID=1+2*FIELDS.index("condition")


def objective(model, batch, examples, field_scale, kd_scale, focus):
    role, kind, boundary, structure, field, shared, q, k, history = model(*(batch[n] for n in INPUTS))
    device = role.device
    b_weights = torch.tensor([1.,3.],device=device)
    weights = torch.ones(field.shape[-1],device=device)
    weights[0] = .45
    if field_scale > 1:
        # Give condition starts and ends additional supervision.
        weights[CONDITION_ID:CONDITION_ID+2] = 2.5
    lhs = (q@k.transpose(1,2))/REL**.5
    n = lhs.shape[1]
    allowed = torch.ones((n,n),dtype=torch.bool,device=device).tril(-1)
    links = lhs.masked_fill(~(allowed & (batch["anchor"][:,None,:]==1)),-1e4)
    parts = {
        "legacy_role": .65*ce(role,batch["role"]) + .45*ce(kind,batch["kind"]),
        "boundary": ce(boundary,batch["boundary"],b_weights),
        "structure": ce(structure,batch["structure"]),
        "field": field_scale*ce(field,batch["field"],weights),
        "time": .45*ce(shared,batch["shared"]),
        "relation": .65*ce(links,batch["parent"]),
        "history": .70*ce(history,batch["history"]),
    }
    if focus:
        labels=batch["field"]
        condition=(labels>=CONDITION_ID)&(labels<=CONDITION_ID+1)
        near=condition.clone()
        near[:,1:] |= condition[:,:-1]
        near[:,:-1] |= condition[:,1:]
        local=labels.masked_fill(~near,-100)
        parts["conditionEdges"]=.8*ce(field,local)
    pairing = [i for i,r in enumerate(examples) if r["mode"]=="pair" and r["teacher"] is not None]
    if pairing and kd_scale:
        teachers = [torch.from_numpy(np.stack([examples[i]["teacher"][j] for i in pairing])).to(device) for j in (0,1)]
        parts["distillation"] = kd_scale*(.7*kl(role[pairing],teachers[0])+.45*kl(kind[pairing],teachers[1]))
    return sum(parts.values()),parts


def layer_index(name, count):
    if name.startswith("enc.encoder.layer."):
        return int(name.split(".")[3])
    return -1 if name.startswith("enc.") else count


def rate_score(report):
    hits = lambda name: report.get(name,[0,1])[0]/max(1,report.get(name,[0,1])[1])
    return (.22*report["boundaryF1"] + .19*hits("structure") + .26*report["exactFieldF1"]
            + .13*hits("exactConditions") + .08*hits("oracleAnchorParent")
            + .06*hits("shared") + .06*hits("history"))


def snapshot(file, values):
    temporary=file.with_suffix(".tmp")
    torch.save(values,temporary)
    temporary.replace(file)


def main():
    p=argparse.ArgumentParser()
    for name in ("checkpoint","records","legacy","curated","clauses","vocab","teacher","output"):
        p.add_argument(name,type=Path)
    p.add_argument("--strategy",choices=("field-head","scope-heads","partial","progressive","full"),required=True)
    p.add_argument("--epochs",type=int,default=7)
    p.add_argument("--patience",type=int,default=2)
    p.add_argument("--threads",type=int,default=1)
    p.add_argument("--seed",type=int,default=1847)
    p.add_argument("--batch",type=int,default=12)
    p.add_argument("--steps",type=int,default=0,help="Optional CPU budget per epoch. Sample re-shuffles each epoch.")
    p.add_argument("--field-scale",type=float,default=.85)
    p.add_argument("--kd-scale",type=float,default=.75)
    p.add_argument("--no-replay",action="store_true")
    p.add_argument("--prior-data-only",action="store_true")
    p.add_argument("--focus-conditions",action="store_true")
    p.add_argument("--layerwise",action="store_true")
    p.add_argument("--schedule",choices=("cosine","constant"),default="cosine")
    p.add_argument("--device",choices=("cpu","mps"),default="cpu")
    p.add_argument("--resume",type=Path)
    args=p.parse_args()
    if min(args.epochs,args.patience,args.threads,args.batch)<1 or min(args.steps,args.field_scale,args.kd_scale)<0:
        p.error("Invalid training hyperparameters")
    if args.device=="mps" and not torch.backends.mps.is_available():
        p.error("MPS unavailable")
    args.output.mkdir(parents=True,exist_ok=True)
    torch.set_num_threads(args.threads)
    torch.manual_seed(args.seed)
    rng=random.Random(args.seed)
    device=torch.device(args.device)
    parent=torch.load(args.checkpoint,weights_only=True,map_location="cpu")
    if "metadata" in parent:
        metadata=parent["metadata"]
    else:
        # A new research cycle may use any selected checkpoint from this trainer.
        metadata={**parent["parentMetadata"],"continuedFrom":sha(args.checkpoint),
                  "previousRecipe":parent["recipe"]["hashes"],"previousEpoch":parent["epoch"]}
    lineage=metadata["base"]
    if sha(args.vocab)!=lineage["tokenizerSha256"] or sha(args.teacher)!=lineage["teacherSha256"]:
        raise ValueError("Checkpoints, teacher and tokenizer must match the R8 experiment")
    model=Student(True,parent["config"])
    model.load_state_dict(parent["state_dict"],strict=True)
    model.to(device)
    count=parent["config"]["num_hidden_layers"]
    groups={}
    for n,param in model.named_parameters():
        idx=layer_index(n,count)
        groups.setdefault(idx,[]).append(param)
    def lr(i):
        if i==count:
            return 1.0e-4
        if not args.layerwise:
            return 8.0e-6
        return 8.0e-6*(.6**(count-i-1))
    opt=torch.optim.AdamW([{"params":v,"lr":lr(i)} for i,v in groups.items()])
    sched=torch.optim.lr_scheduler.LambdaLR(opt,lambda e: .20+.80*(1+math.cos(math.pi*min(e,args.epochs)/args.epochs))/2
                                           if args.schedule=="cosine" else 1.)
    tok=BertTokenizerFast(str(args.vocab),do_lower_case=True)
    authored=rows(args.records)
    train=[r for r in authored if r["split"]=="train" and (not args.prior_data_only or not r["group"].startswith("r9-"))]
    dev=[r for r in authored if r["split"]=="dev"]
    def history_duos(pool):
        return [pair(tok,e["title"],r["text"],history=int(e["id"]==r.get("target")))
                for r in pool if r.get("target") for e in r.get("events",[])]
    whole=[notification(tok,r) for r in train]
    condition_pool=[r for r in whole if CONDITION_ID in r["field"]]
    history_train=history_duos(train)
    pairs=[]
    for row in train:
        prev=""
        u16=row["text"].encode("utf-16-le")
        for unit in row["frames"]:
            text=u16[2*unit["s"]:2*unit["e"]].decode("utf-16-le")
            pairs.append(pair(tok,prev,text,ROLE_MAP[unit["role"]]))
            prev=text
    validation=[notification(tok,r) for r in dev]+history_duos(dev)
    ids=set(json.loads(args.curated.read_text()))
    original=rows(args.legacy)
    boundaries=[notification(tok,r) for r in rng.sample([r for r in original if r["id"] in ids],176)]
    all_clauses=rows(args.clauses)
    legacy_train=[pair(tok,r["prev"],r["text"],r["role"],r.get("kind")) for r in
                  select_pairs([r for r in all_clauses if r["split"]=="train"],256,args.seed)]
    legacy_dev=[pair(tok,r["prev"],r["text"],r["role"],r.get("kind")) for r in
                all_clauses if r["split"] in ("val","val-hand","val-hand4")]
    legacy_dev += [notification(tok,r) for r in original if r["split"]=="regression"]
    if not args.no_replay and args.kd_scale:
        caches_teacher(session(args.teacher),legacy_train)
    recipe={key:value for key,value in vars(args).items() if not isinstance(value,Path) and key!="resume"}
    if not args.focus_conditions:
        recipe.pop("focus_conditions")
    hashes={key:sha(getattr(args,key)) for key in ("checkpoint","records","legacy","curated","clauses","vocab","teacher")}
    recipe.update(hashes=hashes,platform=platform.platform(),torch=str(torch.__version__),trainingMessages=len(train),
                  originalTrainingGroups=len({r["group"] for r in train}),config=parent["config"])
    args.output.joinpath("vocab.txt").write_bytes(args.vocab.read_bytes())
    tok.save_pretrained(args.output/"tokenizer")
    args.output.joinpath("recipe.json").write_text(json.dumps(recipe,ensure_ascii=False,indent=2)+"\n")
    score,best,start,curves=-1.,0,0,[]
    if args.resume:
        saved=torch.load(args.resume,weights_only=True,map_location="cpu")
        if saved["recipe"]!=recipe:
            raise ValueError("Resume needs the same data, parent, device and schedule")
        model.load_state_dict(saved["state_dict"],strict=True)
        opt.load_state_dict(saved["optimizer"])
        sched.load_state_dict(saved["scheduler"])
        start=saved["epoch"]
        score,best,curves=saved["bestScore"],saved["bestEpoch"],saved["curves"]
        rng.setstate(saved["pythonRng"])
        torch.set_rng_state(saved["torchRng"])
        if "mpsRng" in saved:
            torch.mps.set_rng_state(saved["mpsRng"])
        if not (args.output/"best.pt").exists():
            if best != start:
                raise ValueError("Copy the earlier best.pt to the output directory before resuming")
            snapshot(args.output/"best.pt",saved)
    else:
        print(json.dumps({"initial":metrics(model,validation,device),
                          "legacy":evaluate(forward_rows(model,legacy_dev,device),legacy_dev,.35)}),flush=True)
    began=time.perf_counter()
    for epoch in range(start,args.epochs):
        lower = count-1 if args.strategy=="partial" else -1
        if args.strategy=="progressive":
            lower=max(-1,count-1-epoch)
        for idx, params in groups.items():
            for param in params:
                param.requires_grad_(idx>=lower)
        if args.strategy in ("field-head","scope-heads"):
            model.requires_grad_(False)
            model.field.requires_grad_(True)
        if args.strategy=="scope-heads":
            model.struct.requires_grad_(True)
        model.train()
        sampled=list(whole)+history_train+rng.sample(pairs,min(len(pairs),len(whole)//3))
        if args.focus_conditions:
            sampled += condition_pool
        if not args.no_replay:
            sampled += rng.sample(legacy_train,min(len(legacy_train),len(whole)//4))
            sampled += rng.sample(boundaries,min(len(boundaries),len(whole)//4))
        rng.shuffle(sampled)
        batches=[]
        for i in range(0,len(sampled),args.batch*5):
            bucket=sorted(sampled[i:i+args.batch*5],key=lambda row:len(row["input_ids"]))
            batches.extend(bucket[j:j+args.batch] for j in range(0,len(bucket),args.batch))
        rng.shuffle(batches)
        if args.steps:
            batches=batches[:args.steps]
        losses=Counter()
        for chunk in batches:
            batch={key:value.to(device) for key,value in pad(chunk).items()}
            opt.zero_grad(set_to_none=True)
            total,components=objective(model,batch,chunk,args.field_scale,args.kd_scale,args.focus_conditions)
            total.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(),1.)
            opt.step()
            losses.update({key:float(value.detach()) for key,value in components.items()})
        dev_metrics=metrics(model,validation,device)
        legacy=evaluate(forward_rows(model,legacy_dev,device),legacy_dev,.35)
        retention=.5*(legacy["role"][0]/legacy["role"][1]+legacy["kind"][0]/legacy["kind"][1])
        dev_score=rate_score(dev_metrics)*.9+.10*retention
        report={"epoch":epoch+1,"steps":len(batches),"dev":dev_metrics,"legacy":legacy,
                "score":dev_score,"seconds":time.perf_counter()-began,
                "lrs":dict(zip(groups,[g["lr"] for g in opt.param_groups])),
                "trainable":sum(v.numel() for v in model.parameters() if v.requires_grad),
                "trainLoss":{key:value/len(batches) for key,value in losses.items()}}
        curves.append(report)
        sched.step()
        improved=dev_score>score+1e-5
        if improved:
            score,best=dev_score,epoch+1
        state={"state_dict":model.state_dict(),"config":parent["config"],"parentMetadata":metadata,"recipe":recipe,
               "optimizer":opt.state_dict(),"scheduler":sched.state_dict(),"epoch":epoch+1,"bestEpoch":best,
               "bestScore":score,"curves":curves,"pythonRng":rng.getstate(),"torchRng":torch.get_rng_state()}
        if args.device=="mps":
            state["mpsRng"]=torch.mps.get_rng_state()
        snapshot(args.output/"last.pt",state)
        if improved:
            snapshot(args.output/"best.pt",state)
        args.output.joinpath("curves.json").write_text(json.dumps(curves,ensure_ascii=False,indent=2)+"\n")
        print(json.dumps(report),flush=True)
        if epoch+1-best>=args.patience and (args.strategy!="progressive" or lower==-1):
            break
    print(json.dumps({"bestEpoch":best,"bestScore":score}),flush=True)


if __name__=="__main__":
    main()
