"""Export and verify the selected full-precision RBT3 checkpoint as per-axis INT8."""
import argparse
import json
from pathlib import Path
import shutil
import sys

import numpy as np
import torch
from transformers import BertTokenizerFast

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"exp4-continuation"))
from model import FIELDS, INPUTS, KIND, NEW, OLD, REL, ROLE, STRUCT, Student
from quantize import quantize
from recover import session, sha


def main():
    p=argparse.ArgumentParser()
    for key in ("checkpoint","records","vocab","output"):
        p.add_argument(key,type=Path)
    args=p.parse_args()
    saved=torch.load(args.checkpoint,map_location="cpu",weights_only=True)
    if saved["recipe"]["hashes"]["vocab"] != sha(args.vocab):
        raise ValueError("Tokenizer differs from training")
    torch.set_num_threads(1)
    model=Student(True,saved["config"]).eval()
    model.load_state_dict(saved["state_dict"],strict=True)
    outputs=(*OLD,*NEW)
    work=args.output
    work.mkdir(parents=True,exist_ok=True)
    tok=BertTokenizerFast(str(args.vocab),do_lower_case=True)
    dev=[r["text"] for line in args.records.read_text().splitlines() if (r:=json.loads(line))["split"]=="dev"]
    fixtures=tok(dev,padding=True,truncation=True,max_length=128,return_tensors="pt")
    ordered=tuple(fixtures[n][:2] for n in INPUTS)
    fp32,onnx=work/"model.fp32.onnx",work/"model.onnx"
    dyn={key:{0:"batch"} if key in ("role_logits","kind_logits","history_logits") else {0:"batch",1:"tokens"}
         for key in (*INPUTS,*outputs)}
    torch.onnx.export(model,ordered,fp32,input_names=list(INPUTS),output_names=list(outputs),
                      opset_version=17,dynamic_axes=dyn,dynamo=False)
    converted=quantize(fp32,onnx)
    if onnx.stat().st_size>100_000_000:
        raise ValueError("100 MB deployment limit")
    with torch.no_grad():
        raw=model(*(fixtures[n] for n in INPUTS))
    feeds={n:fixtures[n].numpy() for n in INPUTS}
    base=session(fp32).run(None,feeds)
    compressed=session(onnx).run(None,feeds)
    err=max(float(np.max(np.abs(a.numpy()-b))) for a,b in zip(raw,base))
    if err>.001 or not all(np.isfinite(x).all() for x in compressed):
        raise ValueError("ONNX export failed consistency check")
    mask=feeds["attention_mask"].astype(bool)
    report={}
    for n,a,b in zip(outputs,base,compressed):
        if a.ndim==3:
            a,b=a[mask],b[mask]
        report[n]={"MAE":float(np.abs(a-b).mean()),"max":float(np.abs(a-b).max())}
        if n not in ("relation_query","relation_key"):
            report[n]["argmaxAgreement"]=float((a.argmax(-1)==b.argmax(-1)).mean())
    meta={"name":work.name,"bytes":onnx.stat().st_size,"sha256":sha(onnx),"roles":ROLE,"kinds":KIND,
          "maxLen":64,"boundaryMaxLen":128,"tBoundary":.35,"t":{"none":.6,"item":.6,"op":.6,"attach":.7,"kind":.5},
          "outputs":outputs,"structureRoles":STRUCT,"fields":FIELDS,"relationWidth":REL,
          "tokenizerSha256":sha(args.vocab),"quantization":"int8_per_axis"}
    shutil.copyfile(args.vocab,work/"vocab.txt")
    (work/"clause-model.json").write_text(json.dumps(meta,indent=2)+"\n")
    (work/"export.json").write_text(json.dumps({"epoch":saved["epoch"],"checkpointSha256":sha(args.checkpoint),
        "fp32MaxDelta":err,"int8":report,"devCount":len(dev),"quantizedTensors":len(converted),**meta},indent=2)+"\n")


if __name__=="__main__":
    main()
