"""Train independent character-boundary scorers for explicit task conditions."""
import argparse
from collections import Counter
import gzip
from hashlib import sha256
import json
from pathlib import Path
import unicodedata

import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression


def rows(path):
    return [json.loads(line) for line in path.read_text().splitlines()]


def truth(row):
    return {(f["s"],f["e"]) for task in row["frames"] if task["role"]=="task"
            for f in task.get("fields",[]) if f["type"]=="condition"}


def positions(text):
    return np.cumsum([0,*[len(c.encode("utf-16-le"))//2 for c in text]]).tolist()


def punctuation(text):
    return text.isspace() or unicodedata.category(text).startswith("P")


def features(text, boundary):
    prefix=text[max(0,boundary-4):boundary]
    suffix=text[boundary:boundary+4]
    terms={"at:"+str(min(boundary,8)):1,"remaining:"+str(min(len(text)-boundary,8)):1}
    for width in range(1,5):
        if len(prefix)>=width:
            terms["l"+str(width)+":"+prefix[-width:]]=1
        if len(suffix)>=width:
            terms["r"+str(width)+":"+suffix[:width]]=1
    if prefix and suffix:
        terms["join:"+prefix[-1]+suffix[0]]=1
    terms["break-before"]=int(not prefix or punctuation(prefix[-1]))
    terms["break-after"]=int(not suffix or punctuation(suffix[0]))
    return terms


def dataset(examples):
    inputs=[]
    start,end=[],[]
    for row in examples:
        text=row["text"]
        wanted=truth(row)
        starts={s for s,_ in wanted}
        ends={e for _,e in wanted}
        for i,offset in enumerate(positions(text)):
            inputs.append(features(text,i))
            start.append(int(offset in starts))
            end.append(int(offset in ends))
    return inputs,start,end


def learn(training):
    seq,start,end=dataset(training)
    vector=DictVectorizer()
    x=vector.fit_transform(seq)
    models=[LogisticRegression(C=2.0,class_weight={0:1,1:8},max_iter=450,random_state=817).fit(x,label)
            for label in (start,end)]
    return vector,models


def all_plans(row,vector,models):
    text=row["text"]
    offsets=positions(text)
    x=vector.transform([features(text,i) for i in range(len(offsets))])
    start,end=[m.predict_proba(x)[:,1] for m in models]
    candidates=[]
    for i,left in enumerate(text):
        if start[i]<.12 or punctuation(left):
            continue
        for j in range(i+1,min(i+36,len(text))+1):
            if punctuation(text[j-1]):
                break
            if j-i>=3 and end[j]>=.12:
                p=float(np.sqrt(start[i]*end[j]))
                candidates.append((p,offsets[i],offsets[j]))
    return sorted(candidates,key=lambda a:(-a[0], a[2]-a[1], a[1]))


def select(candidates,threshold):
    selected=set()
    for score,start,end in candidates:
        if score<threshold:
            break
        if all(max(start,s)>=min(end,e) for s,e in selected):
            selected.add((start,end))
    return selected


def counts(examples,predictions,threshold):
    out=Counter()
    for row,candidates in zip(examples,predictions,strict=True):
        gold=truth(row)
        pred=select(candidates,threshold)
        out.update(tp=len(gold&pred),fp=len(pred-gold),fn=len(gold-pred))
    return dict(out)


def output_data(suite,vector,models,threshold):
    with gzip.open(suite,"rt") as stream:
        archive=json.load(stream)
    data=[r["row"] for r in archive["examples"]]
    spans=[all_plans(row,vector,models) for row in data]
    results={}
    for r,options in zip(archive["examples"],spans,strict=True):
        text=r["row"]["text"]
        lookup={o:i for i,o in enumerate(positions(text))}
        results[r["id"]]={"text":text,"selected":[{"s":s,"e":e,"text":text[lookup[s]:lookup[e]]}
                                                  for s,e in sorted(select(options,threshold))]}
    return {"dataSha256":archive["hash"],"global":counts(data,spans,threshold),"messages":results}


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("training",type=Path)
    cli.add_argument("output",type=Path)
    cli.add_argument("--suite",action="append",nargs=2,metavar=("NAME","OUTPUTS"),required=True)
    args=cli.parse_args()
    data=rows(args.training)
    train=[r for r in data if r["split"]=="train"]
    dev=[r for r in data if r["split"]=="dev"]
    if {r["group"] for r in train} & {r["group"] for r in dev}:
        raise ValueError("Training and calibration group overlap")
    vector,models=learn(train)
    plans=[all_plans(row,vector,models) for row in dev]
    grid = [round(float(x),3) for x in np.arange(.30,.91,.05)] + [1.]
    statistics={t:counts(dev,plans,t) for t in grid}
    eligible=[(t,m) for t,m in statistics.items() if m["tp"]>=2 and m["fp"]*2<=m["tp"]]
    threshold=max(eligible,key=lambda v:(v[1]["tp"],-v[1]["fp"],v[0]))[0] if eligible else 1.
    suites={name:output_data(path,vector,models,threshold) for name,path in args.suite}
    canon=lambda t:"".join(c for c in unicodedata.normalize("NFKC",t).lower() if c.isalnum())
    used={canon(r["text"]) for r in train+dev}
    if any(used & {canon(r["text"]) for r in s["messages"].values()} for s in suites.values()):
        raise ValueError("Development text overlaps an evaluation suite")
    checkpoint={"features":vector.get_feature_names_out().tolist(),"start":models[0].coef_[0].tolist(),
                "end":models[1].coef_[0].tolist(),"intercepts":[m.intercept_[0] for m in models]}
    out={"version":1,"trainingSha256":sha256(args.training.read_bytes()).hexdigest(),"trainingMessages":len(train),
         "devMessages":len(dev),"threshold":threshold,"calibration":statistics,"checkpoint":checkpoint,"suites":suites}
    args.output.write_text(json.dumps(out,ensure_ascii=False,separators=(",",":"))+"\n")
    print(json.dumps({"threshold":threshold,"calibration":statistics[threshold],
                      "suites":{n:s["global"] for n,s in suites.items()}},indent=2))


if __name__=="__main__":
    main()
