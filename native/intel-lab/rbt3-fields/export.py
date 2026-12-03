"""Restore the exact training parent and export all inherited and new outputs."""
import argparse
import json
from pathlib import Path
import shutil
import sys
import time

import numpy as np
import torch

from features import sha
from heads import EXTRA, Model, TYPES
from model import INPUTS, NEW, OLD
from quantize import quantize
from recover import session


def main():
    p=argparse.ArgumentParser()
    for n in ("base","checkpoint","vocab","metadata","output"):
        p.add_argument(n,type=Path)
    args=p.parse_args()
    torch.set_num_threads(1)
    saved=torch.load(args.checkpoint,map_location="cpu",weights_only=True,mmap=True)
    parent=torch.load(args.base,map_location="cpu",weights_only=True,mmap=True)
    if saved["recipe"]["checkpoint"]!=sha(args.base) or saved["recipe"]["tokenizer"]!=sha(args.vocab):
        p.error("Parent or tokenizer differs")
    mode=saved["recipe"]["mode"]
    m=Model(parent["config"],mode).eval()
    m.load_state_dict({**parent["state_dict"],**saved["state_dict"]},strict=True)
    names=(*OLD,*NEW,*EXTRA[mode])
    output=args.output
    output.mkdir(parents=True,exist_ok=True)
    ids=torch.tensor([[101,3221,6821,102,0],[101,1355,8024,7027,102]],dtype=torch.int64)
    demo=(ids,ids.ne(0).long(),torch.zeros_like(ids))
    raw=output/"model.fp32.onnx"
    packed=output/"model.onnx"
    dynamic={n:{0:"batch",1:"tokens"} for n in (*INPUTS,*names)}
    for name in ("role_logits","kind_logits","history_logits"):
        dynamic[name]={0:"batch"}
    for name in ("r10_spans","r10_link_start","r10_link_end"):
        if name in names:
            dynamic[name]={0:"batch",2:"tokens",3:"tail_tokens"}
    torch.onnx.export(m,demo,raw,input_names=list(INPUTS),output_names=list(names),opset_version=17,
                      dynamic_axes=dynamic,dynamo=False)
    q=quantize(raw,packed)
    if packed.stat().st_size>=100_000_000:
        raise ValueError("Research package exceeds phone budget")
    fp,int8=session(raw),session(packed)
    errors=[]; agreement=[]; perf=[]
    rng=np.random.default_rng(1910)
    for width in (16,64,128):
        ids=torch.from_numpy(rng.integers(200,parent["config"]["vocab_size"],size=(1,width))).long()
        ids[0,0],ids[0,-1]=101,102
        xyz=(ids,torch.ones_like(ids),torch.zeros_like(ids))
        feeds={n:v.numpy() for n,v in zip(INPUTS,xyz)}
        with torch.no_grad():
            expected=m(*xyz)
        graph=fp.run(None,feeds)
        compressed=int8.run(None,feeds)
        errors.append(max(float(np.abs(a.numpy()-b).max()) for a,b in zip(expected,graph)))
        agreement.append({n:float(np.mean(np.abs(a-b))) for n,a,b in zip(names,graph,compressed)})
        times=[]
        for _ in range(8):
            start=time.perf_counter();int8.run(None,feeds);times.append((time.perf_counter()-start)*1000)
        perf.append(dict(tokens=width,p50Ms=float(np.median(times)),p95Ms=float(np.percentile(times,95)),
                         outputBytes=sum(x.nbytes for x in compressed)))
    if max(errors)>.002 or any(not np.isfinite(x).all() for x in compressed):
        raise ValueError(f"Inconsistent ONNX export {errors}")
    meta=json.loads(args.metadata.read_text())
    threshold=saved["selection"]["threshold"]
    meta.update(name=output.name,bytes=packed.stat().st_size,sha256=sha(packed),tokenizerSha256=sha(args.vocab),
                r10={"mode":mode,"fieldTypes":TYPES,"threshold":threshold},outputs=names)
    shutil.copyfile(args.vocab,output/"vocab.txt")
    (output/"clause-model.json").write_text(json.dumps(meta,indent=2)+"\n")
    (output/"export.json").write_text(json.dumps(dict(meta=meta,fp32Max=max(errors),int8MeanAbsolute=agreement,
                                                     windows=perf,quantized=list(q),checkpointSha=sha(args.checkpoint)),indent=2)+"\n")


if __name__=="__main__":
    main()
