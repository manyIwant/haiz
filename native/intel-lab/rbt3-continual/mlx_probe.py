"""Use RBT3 weights in MLX, check the full forward and run one field-head update."""
import argparse
import json
import platform
import sys
import time
from pathlib import Path

import mlx.core as mx
import numpy as np
import torch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"exp4-continuation"))
from model import Student


def projection(source,w,prefix):
    return source@w[prefix+".weight"].T+w[prefix+".bias"]


def norm(source,w,prefix,epsilon):
    return mx.fast.layer_norm(source,w[prefix+".weight"],w[prefix+".bias"],epsilon)


def encode(ids,mask,types,w,cfg):
    e="enc.embeddings"
    epsilon=cfg["layer_norm_eps"]
    words=w[e+".word_embeddings.weight"][ids]
    positions=w[e+".position_embeddings.weight"][mx.arange(ids.shape[-1])]
    segments=w[e+".token_type_embeddings.weight"][types]
    x=norm(words+positions+segments,w,e+".LayerNorm",epsilon)
    heads=cfg["num_attention_heads"]
    batch,count,width=x.shape
    head_width=width//heads
    bias=mx.where(mask[:,None,None,:]>0,0.,-1e4)
    for i in range(cfg["num_hidden_layers"]):
        scope=f"enc.encoder.layer.{i}"
        attention=scope+".attention.self"
        q,k,v=[projection(x,w,attention+"."+name).reshape(batch,count,heads,head_width).transpose(0,2,1,3)
               for name in ("query","key","value")]
        probs=mx.softmax((q@k.transpose(0,1,3,2))/head_width**.5+bias,axis=-1)
        attended=(probs@v).transpose(0,2,1,3).reshape(batch,count,width)
        projected=projection(attended,w,scope+".attention.output.dense")
        x=norm(x+projected,w,scope+".attention.output.LayerNorm",epsilon)
        intermediate=projection(x,w,scope+".intermediate.dense")
        gelu=.5*intermediate*(1+mx.erf(intermediate/2**.5))
        x=norm(x+projection(gelu,w,scope+".output.dense"),w,scope+".output.LayerNorm",epsilon)
    return x


def infer(features,w):
    ordered=("role","kind","bound","struct","field","shared","query","key","history")
    return [projection(features[:,0] if name in ("role","kind","history") else features,w,name) for name in ordered]


def main():
    p=argparse.ArgumentParser()
    p.add_argument("checkpoint",type=Path)
    p.add_argument("--device",choices=("cpu","gpu"),default="cpu")
    p.add_argument("--runs",type=int,default=15)
    args=p.parse_args()
    if args.runs<1:
        p.error("Positive runs required")
    mx.set_default_device(mx.cpu if args.device=="cpu" else mx.gpu)
    torch.set_num_threads(1)
    c=torch.load(args.checkpoint,map_location="cpu",weights_only=True)
    w={k:mx.array(v.numpy(),dtype=mx.float32) for k,v in c["state_dict"].items()}
    cfg=c["config"]
    rng=np.random.default_rng(1847)
    ids=rng.integers(100,cfg["vocab_size"],(2,64),dtype=np.int32)
    mask=np.ones_like(ids)
    mask[1,48:]=0
    types=np.zeros_like(ids)
    types[1,28:48]=1
    inputs=[mx.array(x) for x in (ids,mask,types)]
    h=encode(*inputs,w,cfg)
    logits=infer(h,w)
    mx.eval(logits)
    model=Student(True,cfg).eval()
    model.load_state_dict(c["state_dict"],strict=True)
    with torch.no_grad():
        ref=model(*(torch.tensor(v,dtype=torch.long) for v in (ids,mask,types)))
    error=max(float(np.max(np.abs(np.array(a)-b.numpy()))) for a,b in zip(logits,ref))
    if error>.001:
        raise ValueError(f"MLX checkpoint forward parity: {error}")
    samples=[]
    for _ in range(args.runs):
        start=time.perf_counter()
        mx.eval(infer(encode(*inputs,w,cfg),w))
        samples.append(1000*(time.perf_counter()-start))
    def head_loss(weight):
        return mx.mean((h@weight.T+w["field.bias"])**2)
    old=w["field.weight"]
    loss,grad=mx.value_and_grad(head_loss)(old)
    updated=old-.001*grad
    after=head_loss(updated)
    mx.eval(loss,after)
    if not np.isfinite(float(after)) or float(after)>=float(loss):
        raise ValueError("MLX field gradient failed")
    print(json.dumps({"device":args.device,"platform":platform.platform(),"maxTorchDelta":error,
                      "lossBefore":float(loss),"lossAfter":float(after),
                      "p50Ms":float(np.median(samples)),"p95Ms":float(np.percentile(samples,95))},indent=2))


if __name__=="__main__":
    main()
