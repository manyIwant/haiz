"""Evaluate a per-axis weight-only INT8 export against FP32 on development data."""
import argparse
import json
from pathlib import Path
import shutil

import numpy as np
import onnx
from onnx import helper, numpy_helper
from transformers import BertTokenizerFast

from model import INPUTS
from recover import session, sha


def quantize(source, dest):
    model=onnx.load(source)
    nodes=list(model.graph.node)
    consumers={}
    for n in nodes:
        for i,value in enumerate(n.input):
            consumers.setdefault(value,[]).append((n,i))
    initializers=[]
    dequant=[]
    selection={}
    for value in model.graph.initializer:
        weights=numpy_helper.to_array(value)
        if weights.dtype!=np.float32 or weights.ndim!=2:
            initializers.append(value)
            continue
        uses=consumers.get(value.name,[])
        choices=[]
        for n,i in uses:
            if n.op_type=="Gather" and i==0:
                choices.append(0)
            elif n.op_type=="MatMul" and i==1:
                choices.append(1)
            elif n.op_type=="Gemm" and i==1:
                transposed=next((a.i for a in n.attribute if a.name=="transB"),0)
                choices.append(0 if transposed else 1)
        if not choices or len(set(choices))!=1:
            initializers.append(value)
            continue
        axis=choices[0]
        scale=np.max(np.abs(weights),axis=1-axis).astype(np.float32)/127
        scale=np.where(scale>0,scale,np.float32(1))
        expanded=np.expand_dims(scale,1-axis)
        packed=np.clip(np.rint(weights/expanded),-127,127).astype(np.int8)
        suffixes=[".int8",".scale",".zero"]
        new=[value.name+s for s in suffixes]
        initializers.extend(numpy_helper.from_array(array,key) for array,key in
                            zip((packed,scale,np.zeros(len(scale),np.int8)),new))
        dequant.append(helper.make_node("DequantizeLinear",new,[value.name],name=value.name+".dequant",axis=axis))
        selection[value.name]=axis
    del model.graph.initializer[:]
    model.graph.initializer.extend(initializers)
    del model.graph.node[:]
    model.graph.node.extend([*dequant,*nodes])
    onnx.checker.check_model(model)
    onnx.save(model,dest)
    return selection


def main():
    p=argparse.ArgumentParser()
    for key in ("source","records","output"):
        p.add_argument(key,type=Path)
    a=p.parse_args()
    source=a.source
    out=a.output
    out.mkdir(parents=True,exist_ok=True)
    fp32=source/"model.fp32.onnx"
    file=out/"model.onnx"
    converted=quantize(fp32,file)
    meta=json.loads((source/"clause-model.json").read_text())
    meta.update(name=out.name,bytes=file.stat().st_size,sha256=sha(file),quantization="int8_per_axis")
    (out/"clause-model.json").write_text(json.dumps(meta,indent=2)+"\n")
    shutil.copyfile(source/"vocab.txt",out/"vocab.txt")
    inputs=[row["text"] for line in a.records.read_text().splitlines() if (row:=json.loads(line))["split"]=="dev"]
    tok=BertTokenizerFast(str(out/"vocab.txt"),do_lower_case=True)
    batch=tok(inputs,truncation=True,max_length=128,padding=True,return_tensors="np")
    feeds={n:batch[n] for n in INPUTS}
    base=session(fp32).run(None,feeds)
    report={"quantization":meta["quantization"],"quantizedTensors":converted,"sha256":meta["sha256"],"bytes":meta["bytes"],"developmentCount":len(inputs)}
    mask=feeds["attention_mask"].astype(bool)
    for name,path in (("perTensor",source/"model.onnx"),("perAxis",file)):
        pred=session(path).run(None,feeds)
        result={}
        for n,x,y in zip(meta["outputs"],base,pred):
            if x.ndim==3:
                x,y=x[mask],y[mask]
            errors=np.abs(x-y)
            result[n]={"mae":float(errors.mean()),"max":float(errors.max())}
            if n not in ("relation_query","relation_key"):
                result[n]["agreement"]=float((x.argmax(-1)==y.argmax(-1)).mean())
        report[name]=result
    (out/"quantization.json").write_text(json.dumps(report,indent=2)+"\n")


if __name__=="__main__":
    main()
