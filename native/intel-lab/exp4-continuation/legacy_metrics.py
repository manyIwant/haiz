"""Score frozen and continued ONNX models on identical legacy clause and boundary cases."""
import argparse
import json
from pathlib import Path

from transformers import BertTokenizerFast

from model import INPUTS, OLD
from recover import session
from train import evaluate, notification, pad, pair, rows


def run(model, vocab, period, pairs):
    tok=BertTokenizerFast(str(vocab),do_lower_case=True)
    cases=[notification(tok,r) for r in period]+[pair(tok,r["prev"],r["text"],r["role"],r.get("kind")) for r in pairs]
    engine=session(model)
    previous=[]
    for base in range(0,len(cases),32):
        chunk=cases[base:base+32]
        batch=pad(chunk)
        values=engine.run(list(OLD),{key:batch[key].numpy() for key in INPUTS})
        previous.extend(tuple(v[i,:len(row["input_ids"])] if v.ndim==3 else v[i] for v in values) for i,row in enumerate(chunk))
    return evaluate(previous,cases)


def main():
    p=argparse.ArgumentParser()
    for key in ("base","rbt3","models","r6","clauses","output"):
        p.add_argument(key,type=Path)
    a=p.parse_args()
    period=[row for row in rows(a.r6) if row["split"]=="holdout"][::4]
    pairs=[r for r in rows(a.clauses) if r["split"] in ("val","val-hand","val-hand4")]
    report={"legacyBoundaryCount":len(period),"legacyClausePairs":len(pairs),"rows":{}}
    report["rows"]["Exp.4"]=run(a.base/"model.onnx",a.base/"vocab.txt",period,pairs)
    report["rows"]["RBT3-frozen"]=run(a.rbt3/"teacher-rbt3.onnx",a.rbt3/"teacher-rbt3.vocab.txt",period,pairs)
    for d in sorted(a.models.iterdir()):
        report["rows"][d.name]=run(d/"model.onnx",d/"vocab.txt",period,pairs)
    a.output.write_text(json.dumps(report,indent=2)+"\n")


if __name__=="__main__":
    main()
