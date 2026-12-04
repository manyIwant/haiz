"""Locate lost gold evidence before decoding without using it to select predictions."""
import argparse
from collections import Counter
import gzip
import json
from pathlib import Path

import numpy as np
import torch

from conditional_proposals import BertTokenizerFast, NAME, Student, TYPES, conditional_tasks, digest, encode, rows, spans_for


def sigmoid(values):
    return 1./(1.+np.exp(-np.clip(values,-40,40)))


def analyze(data,states,model):
    metrics=Counter()
    traces=[]
    for example,encoded in zip(data,states,strict=True):
        offsets=encoded["offsets"]
        hidden=encoded["features"]
        scores={name:sigmoid(hidden@np.asarray(params["weight"],dtype=np.float32)+params["intercept"])
                for name,params in model["heads"].items()}
        for task in conditional_tasks(example):
            score={}
            for kind in TYPES:
                spans=[task] if kind=="task" else spans_for(task,kind)
                evidence=[]
                for span in spans:
                    pair=[]
                    for i,name in enumerate(NAME):
                        choices=scores[f"{kind}-{name}"][offsets[:,i]==span[name]]
                        pair.append(float(choices.max()) if len(choices) else None)
                    evidence.append({"s":span["s"],"e":span["e"],"probabilities":pair})
                score[kind]=evidence
                metrics[kind+"Total"]+=len(evidence)
                for item in evidence:
                    a,b=item["probabilities"]
                    if a is None or b is None:
                        metrics[kind+"TokenizerLoss"]+=1
                    else:
                        metrics[kind+"PassFloor"]+=int(a>=.08 and b>=.08)
                        metrics[kind+"MinAboveHalf"]+=int(min(a,b)>=.5)
            traces.append({"id":example["id"],"text":example["text"],"evidence":score})
    return {"n":len(data),"metrics":dict(metrics),"traces":traces}


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("checkpoint",type=Path)
    cli.add_argument("vocab",type=Path)
    cli.add_argument("prediction",type=Path)
    cli.add_argument("output",type=Path)
    cli.add_argument("--suite",nargs=2,action="append",required=True)
    args=cli.parse_args()
    recipe=json.loads(args.prediction.read_bytes())
    if digest(args.checkpoint)!=recipe["modelSha256"] or digest(args.vocab)!=recipe["vocabSha256"]:
        raise ValueError("Audit requires the same checkpoint and vocabulary")
    payload=torch.load(args.checkpoint,map_location="cpu",weights_only=True)
    model=Student(True,payload["config"]).eval()
    model.load_state_dict(payload["state_dict"],strict=True)
    tokenizer=BertTokenizerFast(vocab_file=str(args.vocab),do_lower_case=True)
    out={}
    for name,file in args.suite:
        path=Path(file)
        fingerprint=digest(path)
        if recipe["eval"][name]["hash"]!=fingerprint:
            raise ValueError("Audit data differs from inference")
        selected=[r for r in rows(path) if conditional_tasks(r)]
        out[name]={"dataSha256":fingerprint,**analyze(selected,encode(model,tokenizer,selected),recipe)}
    with gzip.open(args.output,"wt") as stream:
        json.dump(out,stream,ensure_ascii=False,separators=(",",":"))
    print(json.dumps({n:s["metrics"] for n,s in out.items()},indent=2))


if __name__=="__main__":
    main()
