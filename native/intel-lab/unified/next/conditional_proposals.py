"""Fit new conditional-task span heads on contextual features from the frozen R9 encoder."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import string
import sys
import unicodedata

import numpy as np
import sklearn
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold,GroupShuffleSplit
import torch
from transformers import BertTokenizerFast

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"exp4-continuation"))
from model import Student

CASE_MARKS=set(string.punctuation+"、，。；！？：‘’“”")
TASK="task"
TYPES=("task","condition","action")
NAME=("s","e")
MAX_LENGTH=192
SEED=817


def digest(path):
    with path.open("rb") as stream:
        from hashlib import file_digest
        return file_digest(stream,"sha256").hexdigest()


def rows(path):
    return [json.loads(line) for line in path.read_text().splitlines() if line]


def key(text):
    return "".join(c for c in unicodedata.normalize("NFKC",text).lower() if c.isalnum())


def conditional_tasks(row):
    return [f for f in row["frames"] if f["role"]==TASK and any(x["type"]=="condition" for x in f["fields"])]


def boundaries(row,kind):
    if kind==TASK:
        return [(f["s"],f["e"]) for f in conditional_tasks(row)]
    return [(x["s"],x["e"]) for f in conditional_tasks(row) for x in f["fields"] if x["type"]==kind]


def chart(text):
    offsets=[0]
    for char in text:
        offsets.append(offsets[-1]+(2 if ord(char)>65535 else 1))
    return offsets


@torch.inference_mode()
def encode(model,tokenizer,data,threads=2):
    torch.set_num_threads(threads)
    result=[]
    for start in range(0,len(data),16):
        texts=[r["text"] for r in data[start:start+16]]
        batch=tokenizer(texts,return_offsets_mapping=True,return_tensors="pt",padding=True,
                        truncation=True,max_length=MAX_LENGTH)
        original=batch.pop("offset_mapping").numpy()
        states=model.enc(**batch).last_hidden_state.numpy()
        for text,mapping,features in zip(texts,original,states,strict=True):
            use=(mapping[:,0]!=mapping[:,1])
            bounds=mapping[use]
            maps=np.asarray(chart(text))[bounds]
            result.append({"offsets":maps,"chars":bounds,"features":features[use]})
    return result


def train(data,features):
    stacked=np.vstack([r["features"] for r in features])
    heads={}
    for kind in TYPES:
        for side in range(2):
            labels=[]
            for row,source in zip(data,features,strict=True):
                expected={x[side] for x in boundaries(row,kind)}
                labels.extend(int(p in expected) for p in source["offsets"][:,side])
            if len(set(labels))<2:
                raise ValueError(f"Training needs both positive and negative evidence for {kind} {side}")
            heads[(kind,side)]=LogisticRegression(C=.7,class_weight={0:1,1:8},
                max_iter=400,random_state=SEED).fit(stacked,labels)
    return heads


def spans(text,features,heads,kind,maximum,floor):
    x=features["features"]
    if len(x)==0:
        return []
    starts,ends=(heads[kind,side].predict_proba(x)[:,1] for side in range(2))
    return candidate_spans(text,features,kind,maximum,floor,starts,ends)


def candidate_spans(text,features,kind,maximum,floor,starts,ends):
    char=features["chars"]
    offsets=features["offsets"]
    index=[idx for idx,p in enumerate(starts) if p>=floor and text[char[idx,0]] not in CASE_MARKS]
    final=[idx for idx,p in enumerate(ends) if p>=floor and text[char[idx,1]-1] not in CASE_MARKS]
    choices=[]
    for i in index:
        for j in final:
            if i>j or offsets[j,1]-offsets[i,0]>maximum:
                continue
            s,e=int(offsets[i,0]),int(offsets[j,1])
            if e-s<(4 if kind==TASK else 1):
                continue
            raw=text[char[i,0]:char[j,1]]
            if (kind!="task" and any(c in raw for c in "；。！？\n")) or not raw.strip():
                continue
            choices.append({"s":s,"e":e,"text":raw,"score":float(np.sqrt(starts[i]*ends[j]))})
    return sorted(choices,key=lambda x:(-x["score"],x["e"]-x["s"],x["s"]))


def inside(a,b):
    return a["s"]>=b["s"] and a["e"]<=b["e"]


def overlaps(a,b):
    return min(a["e"],b["e"])>max(a["s"],b["s"])


def predict(row,features,heads,floor=.08):
    text=row["text"]
    conditions=spans(text,features,heads,"condition",48,floor)
    actions=spans(text,features,heads,"action",20,floor)
    candidates=[]
    for task in spans(text,features,heads,TASK,120,floor)[:60]:
        for condition in [c for c in conditions if inside(c,task)][:4]:
            possible=[a for a in actions if inside(a,task) and not overlaps(a,condition)]
            if not possible:
                continue
            act=possible[0]
            score=(task["score"]**2*condition["score"]*act["score"])**.25
            candidates.append({"s":task["s"],"e":task["e"],"text":task["text"],"condition":condition,"action":act,
                               "score":float(score)})
    return sorted(candidates,key=lambda p:-p["score"])


def select(candidates,threshold):
    result=[]
    for p in candidates:
        if p["score"]<threshold:
            break
        if not any(overlaps(p,other) for other in result):
            result.append(p)
    return result


def relation_features(proposal,context):
    x=context["features"]
    offsets=context["offsets"]
    spans=(proposal,proposal["condition"],proposal["action"])
    encodings=[]
    for span in spans:
        include=(offsets[:,0]>=span["s"])&(offsets[:,1]<=span["e"])
        encodings.append(x[include].mean(axis=0) if include.any() else np.zeros(x.shape[1],dtype=x.dtype))
    condition,action=spans[1:]
    geometry=np.array([np.log1p(s["e"]-s["s"]) for s in spans] + [
        float(condition["s"]<action["s"]),np.log1p(min(abs(action["s"]-condition["e"]),
                                                     abs(condition["s"]-action["e"])))],
        dtype=x.dtype)
    return np.concatenate([*encodings,geometry])


def spans_for(row,field):
    return [{"s":f["s"],"e":f["e"]} for f in row["fields"] if f["type"]==field]


def valid_pair(task,proposal):
    return (task["s"],task["e"])==(proposal["s"],proposal["e"]) and all(
        {"s":proposal[name]["s"],"e":proposal[name]["e"]} in spans_for(task,name)
        for name in TYPES[1:])


def selected_negatives(row,context,candidates):
    expected=conditional_tasks(row)
    return [relation_features(p,context) for p in candidates[:16]
            if not any(valid_pair(task,p) for task in expected)]


def train_relation(rows,features,mined,use_perturbations):
    samples,labels=[],[]
    for row,context,candidates in zip(rows,features,mined,strict=True):
        expected=conditional_tasks(row)
        ends=list(dict.fromkeys(context["offsets"][:,1].tolist()))
        for task in expected:
            for condition in spans_for(task,"condition"):
                for action in spans_for(task,"action"):
                    if not overlaps(condition,action):
                        samples.append(relation_features({**task,"condition":condition,"action":action},context))
                        labels.append(1)
                        if use_perturbations and condition["e"] in ends:
                            edge=ends.index(condition["e"])
                            for j in (edge-1,edge+1):
                                if 0<=j<len(ends) and condition["s"]<ends[j]<task["e"]:
                                    alternate={**task,"condition":{**condition,"e":ends[j]},"action":action}
                                    if not overlaps(alternate["condition"],action) and not valid_pair(task,alternate):
                                        samples.append(relation_features(alternate,context))
                                        labels.append(0)
        negatives=selected_negatives(row,context,candidates)
        samples.extend(negatives)
        labels.extend([0]*len(negatives))
    head=LogisticRegression(C=.15,class_weight="balanced",max_iter=350,random_state=SEED)
    head.fit(np.asarray(samples),labels)
    return head,dict(Counter(labels))


def proposals_for(row,context,heads,relation,floor):
    lattice=predict(row,context,heads,floor)
    if relation is None or not lattice:
        return lattice
    shortlist=lattice[:24]
    pair_scores=relation.predict_proba([relation_features(p,context) for p in shortlist])[:,1]
    ranked=[{**p,"boundaryScore":p["score"],"relationScore":float(score),"score":float(np.sqrt(score*p["score"]))}
            for p,score in zip(shortlist,pair_scores,strict=True)]
    return sorted(ranked,key=lambda p:-p["score"])


def compatible(g,p):
    amount=max(0,min(g["e"],p["e"])-max(g["s"],p["s"]))
    union=max(g["e"],p["e"])-min(g["s"],p["s"])
    return amount/union>=.55


def evaluate(data,predictions,threshold):
    stats=Counter(n=len(data))
    for row,candidates in zip(data,predictions,strict=True):
        expected=conditional_tasks(row)
        out=select(candidates,threshold)
        matched=set()
        for p in out:
            i=next((i for i,g in enumerate(expected) if i not in matched and compatible(g,p)),None)
            if i is not None:
                matched.add(i)
                stats["tp"]+=1
                stats["exactSpan"]+=int((expected[i]["s"],expected[i]["e"])==(p["s"],p["e"]))
                for name in ("condition","action"):
                    f=p[name]
                    stats["exact"+name]+=int(any(g["type"]==name and (g["s"],g["e"])==(f["s"],f["e"])
                                                for g in expected[i]["fields"]))
            else:
                stats["fp"]+=1
        stats["fn"]+=len(expected)-len(matched)
        stats["gold"]+=len(expected)
    return {name:stats[name] for name in ("n","gold","tp","fp","fn","exactSpan","exactcondition","exactaction")}


def coverage(data,predictions):
    """Count exact task evidence available before thresholding, without choosing by gold."""
    stats=Counter()
    for row,candidates in zip(data,predictions,strict=True):
        for task in conditional_tasks(row):
            wanted={kind:{(f["s"],f["e"]) for f in task["fields"] if f["type"]==kind} for kind in TYPES[1:]}
            correct=[p for p in candidates if (p["s"],p["e"])==(task["s"],task["e"])]
            linked=lambda p: all((p[k]["s"],p[k]["e"]) in wanted[k] for k in TYPES[1:])
            stats.update(gold=1,taskInLattice=int(bool(correct)),exactTupleInLattice=int(any(map(linked,correct))),
                         exactTupleInTop3=int(any(linked(p) for p in candidates[:3] if p in correct)))
    return {k:stats[k] for k in ("gold","taskInLattice","exactTupleInLattice","exactTupleInTop3")}


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("checkpoint",type=Path)
    cli.add_argument("vocab",type=Path)
    cli.add_argument("training",type=Path)
    cli.add_argument("output",type=Path)
    cli.add_argument("--checkpoint-sha",required=True)
    cli.add_argument("--relational",choices=("partition","crossfit"),help="Train a separate relation scorer on held-out training groups")
    cli.add_argument("--span-floor",type=float,default=.08,help="Minimum endpoint probability before building the lattice")
    cli.add_argument("--calibration",type=Path,help="Use the dev split of a fixed comparison corpus")
    cli.add_argument("--suite",nargs=2,metavar=("NAME","JSONL"),action="append",required=True)
    args=cli.parse_args()
    if not 0<args.span_floor<1:
        cli.error("--span-floor must be between zero and one")
    if digest(args.checkpoint)!=args.checkpoint_sha:
        raise ValueError("Expected original R9 full-parameter checkpoint")
    torch.manual_seed(SEED)
    checkpoint=torch.load(args.checkpoint,map_location="cpu",weights_only=True)
    model=Student(True,checkpoint["config"])
    model.load_state_dict(checkpoint["state_dict"],strict=True)
    model.eval()
    tokenizer=BertTokenizerFast(vocab_file=str(args.vocab),do_lower_case=True)
    data=rows(args.training)
    train_split=[r for r in data if r["split"]=="train"]
    dev=[r for r in (rows(args.calibration) if args.calibration else data) if r["split"]=="dev"]
    if not dev or {r["group"] for r in train_split}&{r["group"] for r in dev} or (
        {key(r["text"]) for r in train_split}&{key(r["text"]) for r in dev}
    ):
        raise ValueError("Calibration and training use distinct composition groups")
    features=encode(model,tokenizer,train_split)
    relation=None
    if args.relational=="partition":
        left,right=next(GroupShuffleSplit(test_size=.35,random_state=SEED).split(
            train_split,groups=[r["group"] for r in train_split]))
        heads=train([train_split[i] for i in left],[features[i] for i in left])
        pairs=[predict(train_split[i],features[i],heads,args.span_floor) for i in right]
        relation,mine=train_relation([train_split[i] for i in right],[features[i] for i in right],pairs,False)
        relation_training={"boundaryTraining":len(left),"relationTraining":len(right)}
    else:
        heads=train(train_split,features)
        if args.relational=="crossfit":
            pairs=[None]*len(train_split)
            folds=GroupKFold(3).split(train_split,groups=[r["group"] for r in train_split])
            for left,right in folds:
                fold_heads=train([train_split[i] for i in left],[features[i] for i in left])
                for i in right:
                    pairs[i]=predict(train_split[i],features[i],fold_heads,args.span_floor)
            relation,mine=train_relation(train_split,features,pairs,True)
            relation_training={"boundaryTraining":len(train_split),"relationTraining":len(train_split),"folds":3}
    dev_proposals=[proposals_for(row,x,heads,relation,args.span_floor)
                   for row,x in zip(dev,encode(model,tokenizer,dev),strict=True)]
    table={round(i/100,2):evaluate(dev,dev_proposals,i/100) for i in range(16,85,3)}
    eligible=[(th,stats) for th,stats in table.items() if stats["tp"]>=2 and stats["fp"]*2<=stats["tp"]]
    threshold=max(eligible,key=lambda item:(item[1]["tp"],-item[1]["fp"],item[0]))[0] if eligible else 1.
    result={"seed":SEED,"modelSha256":args.checkpoint_sha,"vocabSha256":digest(args.vocab),
            "versions":{"torch":torch.__version__,"sklearn":sklearn.__version__},"spanFloor":args.span_floor,
            "dataSha256":digest(args.training),"trainingMessages":len(train_split),"threshold":threshold,
            "calibrationDataSha256":digest(args.calibration or args.training),"calibrationMessages":len(dev),
            "calibration":table,"heads":{
                f"{kind}-{NAME[side]}":{"weight":h.coef_[0].tolist(),"intercept":h.intercept_[0]}
                for (kind,side),h in heads.items()},"eval":{}}
    if relation is not None:
        result["relation"]={"strategy":args.relational,"intercept":relation.intercept_[0],
                            "weights":relation.coef_[0].tolist(),"mined":mine,**relation_training}
    seen={key(r["text"]) for r in train_split+dev}
    for name,path in args.suite:
        path=Path(path)
        sample=rows(path)
        if seen & {key(r["text"]) for r in sample}:
            raise ValueError(f"Evaluation inputs overlap training: {name}")
        candidates=[proposals_for(row,source,heads,relation,args.span_floor)
                    for row,source in zip(sample,encode(model,tokenizer,sample),strict=True)]
        result["eval"][name]={"hash":digest(path),"stats":evaluate(sample,candidates,threshold),
            "oracleCoverage":coverage(sample,candidates),
            "messages":[{"id":r["id"],"text":r["text"],"proposals":select(p,threshold),
                         "top":p[:3]} for r,p in zip(sample,candidates,strict=True)]}
    args.output.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n")
    print(json.dumps({"threshold":threshold,"dev":table.get(threshold),
                      "eval":{k:v["stats"] for k,v in result["eval"].items()}},indent=2))


if __name__=="__main__":
    main()
