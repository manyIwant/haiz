"""Measure action choice under oracle condition and action anchors."""
import argparse
from collections import Counter
import gzip
import json
from pathlib import Path

import torch

from conditional_proposals import BertTokenizerFast, Student, digest, encode, rows
from link_conditions import ConditionLinker


def audit(data,states,head):
    metrics=Counter()
    cases=[]
    for row,content in zip(data,states,strict=True):
        positions={int(offset[0]):i for i,offset in enumerate(content["offsets"])}
        tasks=[f for f in row["frames"] if f["role"]=="task"]
        actions=[(i,f) for i,task in enumerate(tasks) for f in task["fields"] if f["type"]=="action"]
        conditions=[(i,f) for i,task in enumerate(tasks) for f in task["fields"] if f["type"]=="condition"]
        if not actions or not conditions:
            continue
        _,logits=head(torch.from_numpy(content["features"])[None])
        edges=logits[0].sigmoid().numpy()
        for owner,condition in conditions:
            valid_actions=[(i,f) for i,f in actions if f["s"] in positions]
            if condition["s"] not in positions or not any(i==owner for i,_ in valid_actions):
                metrics["unrepresentable"]+=1
                continue
            choices=[{"owner":i,"s":f["s"],"e":f["e"],
                      "p":float(edges[positions[condition["s"]],positions[f["s"]]]),
                      "distance":max(f["s"]-condition["e"],condition["s"]-f["e"],0)}
                     for i,f in valid_actions]
            if all(c["owner"]==owner for c in choices):
                metrics["singleOwner"]+=1
                continue
            ranked=sorted(choices,key=lambda c:-c["p"])
            nearest=min(choices,key=lambda c:c["distance"])
            metrics.update(ambiguous=1,learnedCorrect=int(ranked[0]["owner"]==owner),
                           nearestCorrect=int(nearest["owner"]==owner))
            cases.append({"id":row["id"],"text":row["text"],"condition":condition,
                          "goldOwner":owner,"ranked":ranked,"nearest":nearest})
    return {"metrics":dict(metrics),"cases":cases}


@torch.inference_mode()
def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("parent",type=Path)
    cli.add_argument("vocab",type=Path)
    cli.add_argument("head",type=Path)
    cli.add_argument("output",type=Path)
    cli.add_argument("--suite",nargs=2,action="append",required=True)
    args=cli.parse_args()
    payload=torch.load(args.head,map_location="cpu",weights_only=True)
    meta=payload["metadata"]
    if digest(args.parent)!=meta["checkpointSha256"] or digest(args.vocab)!=meta["vocabSha256"]:
        raise ValueError("R9 parent and vocabulary must match")
    parent=torch.load(args.parent,map_location="cpu",weights_only=True)
    encoder=Student(True,parent["config"]).eval()
    encoder.load_state_dict(parent["state_dict"],strict=True)
    tokenizer=BertTokenizerFast(vocab_file=str(args.vocab),do_lower_case=True)
    head=ConditionLinker(meta["inputSize"]).eval()
    head.load_state_dict(payload["model"],strict=True)
    result={}
    for name,source in args.suite:
        path=Path(source)
        data=[r for r in rows(path) if any(f["type"]=="condition" for task in r["frames"] for f in task["fields"])]
        result[name]={"sha256":digest(path),**audit(data,encode(encoder,tokenizer,data),head)}
    with gzip.open(args.output,"wt") as output:
        json.dump(result,output,ensure_ascii=False,separators=(",",":"))
    print(json.dumps({name:suite["metrics"] for name,suite in result.items()},indent=2))


if __name__=="__main__":
    main()
