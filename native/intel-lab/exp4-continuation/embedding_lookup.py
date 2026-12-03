"""Move row-wise dequantization after embedding lookup, preserving FP32 outputs."""
import argparse
import json
from pathlib import Path
import statistics
import time

import numpy as np
import onnx
from onnx import helper, numpy_helper
from transformers import BertTokenizerFast

from model import INPUTS
from recover import session, sha


def transform(source, destination):
    model=onnx.load(source)
    init={v.name:numpy_helper.to_array(v) for v in model.graph.initializer}
    consumers={}
    for node in model.graph.node:
        for name in node.input:
            consumers.setdefault(name,[]).append(node)
    removable=set()
    replacements={}
    for node in model.graph.node:
        if node.op_type!="DequantizeLinear" or not node.output[0].startswith("enc.embeddings."):
            continue
        if next((a.i for a in node.attribute if a.name=="axis"),None)!=0:
            continue
        q, scale, zero = node.input
        if init[q].ndim!=2 or np.any(init[zero]!=0):
            continue
        output=node.output[0]
        used=consumers[output]
        if any(n.op_type!="Gather" or n.input[0]!=output or
               next((a.i for a in n.attribute if a.name=="axis"),0)!=0 for n in used):
            continue
        removable.add(node.name)
        for gather in used:
            prefix=gather.output[0]+".row."
            index=gather.input[1]
            axes=prefix+"axes"
            model.graph.initializer.append(numpy_helper.from_array(np.asarray([-1],dtype=np.int64),axes))
            replacements[gather.name]=[
                helper.make_node("Gather",[q,index],[prefix+"q"],name=prefix+"gather_q"),
                helper.make_node("Gather",[scale,index],[prefix+"s"],name=prefix+"gather_scale"),
                helper.make_node("Cast",[prefix+"q"],[prefix+"fp"],to=onnx.TensorProto.FLOAT,name=prefix+"cast"),
                helper.make_node("Unsqueeze",[prefix+"s",axes],[prefix+"scale"],name=prefix+"unsqueeze"),
                helper.make_node("Mul",[prefix+"fp",prefix+"scale"],list(gather.output),name=prefix+"dequantize"),
            ]
    if len(replacements)!=3:
        raise ValueError(f"Expected three BERT embedding lookups, found {len(replacements)}")
    nodes=[part for node in model.graph.node if node.name not in removable
           for part in replacements.get(node.name,[node])]
    del model.graph.node[:]
    model.graph.node.extend(nodes)
    still_used={key for node in nodes for key in node.input}
    kept=[v for v in model.graph.initializer if v.name in still_used]
    del model.graph.initializer[:]
    model.graph.initializer.extend(kept)
    onnx.checker.check_model(model)
    onnx.save(model,destination)


def main():
    p=argparse.ArgumentParser()
    for key in ("source","records","output","report"):
        p.add_argument(key,type=Path)
    a=p.parse_args()
    original=a.source/"model.onnx"
    transform(original,a.output)
    old,new=session(original),session(a.output)
    tok=BertTokenizerFast(str(a.source/"vocab.txt"),do_lower_case=True)
    data=[r["text"] for line in a.records.read_text().splitlines() if (r:=json.loads(line))["split"]=="dev"]
    batch=tok(data,padding=True,max_length=128,truncation=True,return_tensors="np")
    values={name:batch[name] for name in INPUTS}
    result_a=old.run(None,values)
    result_b=new.run(None,values)
    maximum=max(float(np.max(np.abs(a-b))) for a,b in zip(result_a,result_b))
    if maximum>1e-4:
        raise ValueError("Embedding optimization changed outputs")
    # Same short window and session settings for both versions, after a warmup.
    sample={key:value[:1] for key,value in values.items()}
    measure={}
    for name,engine in (("before",old),("after",new)):
        engine.run(None,sample)
        timings=[]
        for _ in range(30):
            start=time.perf_counter()
            engine.run(None,sample)
            timings.append((time.perf_counter()-start)*1000)
        measure[name]={"p50Ms":statistics.median(timings),"p95Ms":float(np.quantile(timings,.95))}
    a.report.write_text(json.dumps({"sha256":sha(a.output),"maxLogitDelta":maximum,"rows":len(data),
                                    "oneWindowNativeOrt":measure},indent=2)+"\n")


if __name__=="__main__":
    main()
