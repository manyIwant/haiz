"""Test task-count supervision as independent evidence for choosing an existing R9 plan."""
import argparse
from collections import Counter
from hashlib import sha256
import gzip
import json
from pathlib import Path
import unicodedata

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import make_pipeline


def read_plans(path):
    with gzip.open(path, "rt") as stream:
        return json.load(stream)


def clean(text):
    return unicodedata.normalize("NFKC", text).lower()


def canon(text):
    return "".join(c for c in clean(text) if c.isalnum())


def task_count(frames):
    return sum(f["role"] == "task" for f in frames)


def build_examples(fixture, plans):
    rows = {row["id"]: row for row in fixture}
    result = []
    for item in plans["rows"]:
        gold = rows[item["id"]]
        if gold["text"] != item["text"] or gold["group"] != item["group"]:
            raise ValueError(f"Candidate and gold inputs differ for {item['id']}")
        if not item["candidates"]:
            raise ValueError(f"No decoded candidate for {item['id']}")
        result.append({**item,"truth":min(3,task_count(gold["frames"]))})
    if len(rows) != len(result):
        raise ValueError("Candidate coverage does not match gold")
    return result


def feature(row):
    return clean(row["text"])


def fit(rows):
    classifier = make_pipeline(
        TfidfVectorizer(analyzer="char",ngram_range=(1,3),min_df=2,sublinear_tf=True,max_features=16000),
        LogisticRegression(C=3.0,max_iter=350,random_state=817),
    )
    return classifier.fit([feature(r) for r in rows],[r["truth"] for r in rows])


def probabilities(classifier, rows):
    return [dict(zip(classifier.classes_, values, strict=True))
            for values in classifier.predict_proba([feature(r) for r in rows])]


def decide(row, proba, policy):
    plans = row["candidates"]
    base = min(3,task_count(plans[0]["output"]["frames"]))
    if policy is None:
        return 0
    minimum, margin, max_cost, protect = policy
    winner = max(proba,key=proba.get)
    if (winner == base or proba[winner] < minimum or
            proba[winner] - proba[base] < margin or (protect and winner < base)):
        return 0
    return next((i for i,p in enumerate(plans)
                 if min(3,task_count(p["output"]["frames"])) == winner
                 and plans[0]["rankingScore"] - p["rankingScore"] <= max_cost), 0)


def summarize(rows, selections):
    stats = Counter({"n":len(rows)})
    changed = []
    for r, i in zip(rows,selections,strict=True):
        initial, selected = r["candidates"][0], r["candidates"][i]
        pred, old = selected["result"], initial["result"]
        stats.update(complete=int(pred["complete"]),strict=int(pred["labelComplete"]),
                     highRisk=int(pred["highRisk"]>0),missed=pred["fn"],extra=pred["fp"],
                     lost=int(old["complete"] and not pred["complete"]),
                     fixed=int(pred["complete"] and not old["complete"]),switched=int(i!=0))
        if i:
            changed.append({"id":r["id"],"text":r["text"],"newIndex":i,
                            "original":initial["output"]["frames"],"candidate":selected["output"]["frames"],
                            "complete":pred["complete"],"originalComplete":old["complete"]})
    return dict(stats), changed


def cohort(rows, proba, policy):
    choices=[decide(r,p,policy) for r,p in zip(rows,proba,strict=True)]
    base,_=summarize(rows,[0]*len(rows))
    oracle,_=summarize(rows,[next((i for i, p in enumerate(r["candidates"])
                                  if min(3,task_count(p["output"]["frames"])) == r["truth"]),0) for r in rows])
    result, changed = summarize(rows,choices)
    count_accuracy = sum(max(p,key=p.get)==r["truth"] for r,p in zip(rows,proba,strict=True))
    count_baseline = sum(min(3,task_count(r["candidates"][0]["output"]["frames"]))==r["truth"] for r in rows)
    return {"base":base,"candidate":result,"oracleCount":oracle,"independentCountCorrect":int(count_accuracy),
            "originalCountCorrect":count_baseline,"countBins":dict(Counter(r["truth"] for r in rows)),"changed":changed}


def evaluation_pairs(values):
    result={}
    for item in values:
        name, fixture, archive = item
        with open(fixture) as handle:
            rows=[json.loads(line) for line in handle]
        candidates=read_plans(archive)
        if sha256(Path(fixture).read_bytes()).hexdigest()!=candidates["dataSha256"]:
            raise ValueError(f"Frozen input fingerprint differs in {name}")
        result[name]=(build_examples(rows,candidates),candidates)
    return result


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path)
    parser.add_argument("--suite",nargs=3,metavar=("NAME","JSONL","PLANS"),action="append",required=True)
    args=parser.parse_args()
    suites=evaluation_pairs(args.suite)
    if len({(p["modelSha256"],p["expandedLattice"]) for _,p in suites.values()}) != 1:
        raise ValueError("Candidate generation must use one frozen checkpoint and decoder")
    development,meta=suites.pop("develop")
    train = [r for r in development if r["split"]=="train"]
    dev = [r for r in development if r["split"]=="dev"]
    if {r["group"] for r in train} & {r["group"] for r in dev}:
        raise ValueError("Training and development groups overlap")
    development_texts={canon(r["text"]) for r in development}
    if any(development_texts & {canon(r["text"]) for r in trial} for trial,_ in suites.values()):
        raise ValueError("Development text overlaps evaluation")

    grouped=np.array([r["group"] for r in train])
    oof=[None]*len(train)
    for a,b in GroupKFold(5).split(train,groups=grouped):
        model=fit([train[i] for i in a])
        for i, p in zip(b,probabilities(model,[train[i] for i in b]),strict=True):
            oof[i]=p
    model=fit(train)
    dev_probs=probabilities(model,dev)
    base=sum(r["candidates"][0]["result"]["complete"] for r in train)
    options=[None]+[(m,g,c,protect) for m in (.45,.55,.65,.75) for g in (.16,.32)
                    for c in (.5,1.0,2.0) for protect in (True,False)]
    dev_base,_ = summarize(dev,[0]*len(dev))
    train_base,_ = summarize(train,[0]*len(train))
    eligible=[]
    for policy in options:
        g,_=summarize(train,[decide(r,p,policy) for r,p in zip(train,oof,strict=True)])
        d,_=summarize(dev,[decide(r,p,policy) for r,p in zip(dev,dev_probs,strict=True)])
        if (g["highRisk"]<=train_base["highRisk"] and g["missed"]<=train_base["missed"] and
            g["extra"]<=train_base["extra"] and g["complete"]>=base and g["lost"]<=g["fixed"]//2 and
            d["highRisk"]<=dev_base["highRisk"] and d["missed"]<=dev_base["missed"] and not d["lost"]):
            eligible.append((policy,(g["complete"], -g["lost"], -g["missed"], -g["extra"], -g["switched"])))
    policy=max(eligible,key=lambda result:result[1])[0]
    vectorizer,head=model.steps[0][1],model.steps[1][1]
    output={"version":1,"modelSha256":meta["modelSha256"],"developmentSha256":meta["dataSha256"],
            "policy":policy,"training":{"n":len(train),"groups":len(set(grouped)),
              "model":{"terms":{term:int(i) for term,i in vectorizer.vocabulary_.items()},
                       "idf":vectorizer.idf_.tolist(),"classes":head.classes_.tolist(),
                       "coef":head.coef_.tolist(),"intercept":head.intercept_.tolist()},
              "crossValidation":cohort(train,oof,policy)},
            "dev":cohort(dev,dev_probs,policy),
            "suites":{name:{**cohort(rows,probabilities(model,rows),policy),"dataSha256":plans["dataSha256"]}
                      for name,(rows,plans) in suites.items()}}
    args.output.write_text(json.dumps(output,ensure_ascii=False,separators=(",",":"))+"\n")
    print(json.dumps({"policy":policy,**{name:{k:v for k,v in c.items() if k!="changed"}
                      for name,c in {"dev":output["dev"],**output["suites"]}.items()}},ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
