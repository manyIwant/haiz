"""Fit a temporal-vs-condition evidence gate and apply it to frozen specialist outputs."""
import argparse
from hashlib import sha256
import gzip
import json
from pathlib import Path
import re
import unicodedata

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from learn_scope import truth


def normalize(text):
    text=unicodedata.normalize("NFKC",text).lower()
    return re.sub(r"[0-9一二三四五六七八九十百两]+","〇",text)


def samples(rows):
    cases={}
    for row in rows:
        raw=row["text"].encode("utf-16-le")
        for f in row["frames"]:
            if f["role"]!="task":
                continue
            for field in f["fields"]:
                if field["type"] in ("time","condition"):
                    text=raw[2*field["s"]:2*field["e"]].decode("utf-16-le")
                    cases.setdefault(normalize(text),set()).add(int(field["type"]=="condition"))
    return [(text,next(iter(labels))) for text,labels in cases.items() if len(labels)==1]


def keys(pairs):
    return {(p["condition"]["s"],p["condition"]["e"],p["owner"]) for p in pairs}


def evaluate(suite,predict,threshold):
    kept,removed=[],[]
    stats={"n":suite["count"],"retainedCorrect":0,"availableCorrect":0,"extra":0,"missed":0}
    for case in suite["messages"]:
        actual=case["teacher"]
        if actual:
            predicted=predict([normalize(p["condition"]["text"]) for p in actual])
        else:
            predicted=[]
        keep=[p for p,condition in zip(actual,predicted,strict=True) if condition>=threshold]
        wanted=keys(case["truth"])
        original=keys(actual)
        selected=keys(keep)
        stats["availableCorrect"]+=len(wanted&original)
        stats["retainedCorrect"]+=len(wanted&selected)
        stats["extra"]+=len(selected-wanted)
        stats["missed"]+=len(wanted-selected)
        if keep:
            kept.append({"id":case["id"],"candidates":keep})
        for p,score in zip(actual,predicted,strict=True):
            if score<threshold:
                removed.append({"id":case["id"],"conditionScore":float(score),"candidate":p})
    return {"dataSha256":suite["dataSha256"],"teacherRunSha256":suite["teacherRunSha256"],
            "stats":stats,"kept":kept,"removed":removed}


def local_evidence(path,predict,threshold):
    with gzip.open(path,"rt") as stream:
        data=json.load(stream)
    entries=[]
    for example in data["examples"]:
        view=example["outputs"]["Unified"]["frames"]
        tasks=[f for f in view if f["role"]=="task"]
        fields=[(i,s) for i,f in enumerate(tasks) for s in f["fields"] if s["type"]=="condition"]
        if not fields:
            continue
        scores=predict([normalize(s["text"]) for _,s in fields])
        removed=[(i,s,float(score)) for (i,s),score in zip(fields,scores,strict=True) if score<threshold]
        if not removed:
            continue
        gold=truth(example["row"])
        changed=set()
        for i,f in enumerate(tasks):
            owned=[s for j,s in fields if j==i]
            lost=[s for j,s,_ in removed if j==i]
            if lost and len(lost)==len(owned) and not f.get("reviewReason") and not re.search(r"如果|要是|假如|只有",f["span"]["text"]):
                changed.add(i)
        existing=example["student"]["Unified"]
        pending={i for i,t in enumerate(existing["tasks"]) if t["reminder"]=="review"}
        freed=bool(pending and not existing["review"] and pending<=changed)
        entries.append({"id":example["id"],"text":example["row"]["text"],"allReviewTriggersRemoved":freed,
                        "removed":[{"field":s,"score":score,"matchesAnyGoldSpan":(s["s"],s["e"]) in gold}
                                   for _,s,score in removed]})
    return {"hash":data["hash"],"n":len(data["examples"]),"changes":entries,
            "removedFields":sum(len(r["removed"]) for r in entries),
            "removedGoldFields":sum(f["matchesAnyGoldSpan"] for r in entries for f in r["removed"]),
            "potentialReviewMessages":sum(r["allReviewTriggersRemoved"] for r in entries)}


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("training",type=Path)
    cli.add_argument("output",type=Path)
    cli.add_argument("teacher_suites",nargs="+",type=Path)
    cli.add_argument("--unified",type=Path,nargs="*",default=[])
    args=cli.parse_args()
    source=args.training.read_bytes()
    rows=[json.loads(line) for line in source.splitlines()]
    train_rows=[r for r in rows if r["split"]=="train"]
    dev_rows=[r for r in rows if r["split"]=="dev"]
    if {r["group"] for r in train_rows} & {r["group"] for r in dev_rows}:
        raise ValueError("Group leakage between time condition train and development")
    train=samples(train_rows)
    seen={t for t,_ in train}
    dev=[(t,y) for t,y in samples(dev_rows) if t not in seen]
    vector=TfidfVectorizer(analyzer="char",ngram_range=(1,3),min_df=2,sublinear_tf=True)
    head=LogisticRegression(C=4.0,class_weight="balanced",max_iter=500,random_state=817)
    classifier=make_pipeline(vector,head)
    classifier.fit([x for x,_ in train],[y for _,y in train])
    def predict(values):
        return classifier.predict_proba(values)[:,1]
    dev_predictions=list(zip(dev,predict([x for x,_ in dev]),strict=True))
    attempts=[]
    for i in range(16):
        threshold=.05*i
        lost=sum(y==1 and confidence<threshold for (_,y),confidence in dev_predictions)
        filtered=sum(y==0 and confidence<threshold for (_,y),confidence in dev_predictions)
        if lost==0:
            attempts.append((filtered,-threshold))
    removed,limit=max(attempts)
    threshold=-limit
    suites={}
    for path in args.teacher_suites:
        trial=json.loads(path.read_text())
        known={r["text"] for r in train_rows+dev_rows}
        if any(r["text"] in known for r in trial["messages"]):
            raise ValueError("An evaluation message was used for time/condition development")
        suites[path.stem]=evaluate(trial,predict,threshold)
    checkpoint={"terms":vector.get_feature_names_out().tolist(),"idf":vector.idf_.tolist(),
                "weights":head.coef_[0].tolist(),"intercept":head.intercept_[0]}
    result={"trainingSha256":sha256(source).hexdigest(),"trainPhrases":len(train),"devPhrases":len(dev),
            "threshold":threshold,"devConditionCount":sum(y for _,y in dev),"devTimesRemoved":int(removed),
            "checkpoint":checkpoint,"suites":suites,
            "unified":{path.stem:local_evidence(path,predict,threshold) for path in args.unified}}
    args.output.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n")
    print(json.dumps({k:v for k,v in result.items() if k not in {"suites","checkpoint","unified"}}))
    print(json.dumps({n:s["stats"] for n,s in suites.items()},indent=2))


if __name__=="__main__":
    main()
