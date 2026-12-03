"""Make a shareable per-message matrix, compact metrics and grouped estimates."""
import argparse
import csv
import gzip
import json
from pathlib import Path
import random
import unicodedata
from collections import defaultdict


def paired(result,a,b):
    data=defaultdict(list)
    for r in result["matrix"]:
        data[r["group"]].append(int(r["models"][a]["complete"])-int(r["models"][b]["complete"]))
    values=[sum(g)/len(g) for g in data.values()]
    rng=random.Random(1621)
    sim=sorted(100*sum(rng.choices(values,k=len(values)))/len(values) for _ in range(5000))
    return {"groups":len(values),"point":100*sum(values)/len(values),"p025":sim[125],"p975":sim[4874]}


def norm(text):
    return "".join(c.lower() for c in unicodedata.normalize("NFKC",text) if c.isalnum())


def shingles(text):
    return set(zip(text,text[1:]))


def main():
    p=argparse.ArgumentParser()
    p.add_argument("out",type=Path)
    p.add_argument("reports",nargs="+",type=Path)
    p.add_argument("--prior-corpus",type=Path)
    a=p.parse_args()
    a.out.mkdir(parents=True,exist_ok=True)
    reference={}
    if a.prior_corpus:
        for line in a.prior_corpus.read_text().splitlines():
            row=json.loads(line)
            if row["split"]!="transfer":
                reference[norm(row["text"])]=row["id"]
    for report in a.reports:
        raw=report.read_bytes()
        result=json.loads(raw)
        (a.out/(report.stem+".json.gz")).write_bytes(gzip.compress(raw,mtime=0))
        compact={k:v for k,v in result.items() if k not in ("examples","matrix")}
        for item in ("oracle","allOracle"):
            compact[item]=dict(compact[item])
            compact[item].pop("records")
        compact["groupBootstrap"]={name:paired(result,first,second) for name,first,second in (
            ("two_anchored_minus_expanded","G-two-anchored","R9-expanded"),
            ("routed_fusion_minus_claude","F-fusion","Claude")) if first in result["metrics"]}
        if reference and result["split"]=="confirm":
            refs=[(k,shingles(k),v) for k,v in reference.items()]
            checked=[]
            for row in {r["group"]:r for r in result["matrix"]}.values():
                text=norm(row["text"])
                keys=shingles(text)
                best=max((len(keys&other)/max(1,len(keys|other)),identifier) for _,other,identifier in refs)
                checked.append((row["group"],text in reference,best[0],best[1]))
            compact["corpusOverlap"]={"exact":sum(r[1] for r in checked),"maxBigramJaccard":max(r[2] for r in checked),
                                      "nearAt65Percent":[r for r in checked if r[2]>=.65]}
        (a.out/(report.stem+"-summary.json")).write_text(json.dumps(compact,ensure_ascii=False,indent=2)+"\n")
        if result["split"] not in ("holdout","confirm") or "regression" in report.stem:
            continue
        with (a.out/(report.stem+"-matrix.csv")).open("w",encoding="utf-8-sig",newline="") as handle:
            writer=csv.writer(handle,lineterminator="\n")
            names=list(result["metrics"])
            writer.writerow(["id","group","style","text","winning_families","route_flags",
                             *(name+"_"+k for name in names for k in ("complete","risk","exact","owned","errors"))])
            for row in result["matrix"]:
                writer.writerow([row["id"],row["group"],row["style"],row["text"],"/".join(row["families"]),"/".join(row["signals"]),
                   *(value for name in names for value in (int(row["models"][name]["complete"]),row["models"][name]["highRisk"],
                   len(row["models"][name]["fields"]),len(row["models"][name]["owned"]),"/".join(row["models"][name]["errors"])))])
        if result["split"]=="holdout":
            for row in result["matrix"]:
                reference[norm(row["text"])]=row["id"]


if __name__=="__main__":
    main()
