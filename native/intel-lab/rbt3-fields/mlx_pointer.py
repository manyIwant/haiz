"""Check the official pointer projections against MLX on the inherited Encoder."""
import argparse
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path

import mlx.core as mx
import numpy as np
import torch

from features import sha
from heads import Model

prior=Path(__file__).resolve().parents[1]/"rbt3-continual/mlx_probe.py"
spec=spec_from_file_location("r9_mlx",prior)
backbone=module_from_spec(spec)
spec.loader.exec_module(backbone)


def pointer(hidden, weights, layer, cats, head):
    batch,tokens,_=hidden.shape
    packed=backbone.projection(hidden,weights,layer+".dense").reshape(batch,tokens,cats,head*2)
    q,k=mx.split(packed,2,axis=-1)
    return mx.einsum("bmhd,bnhd->bhmn",q,k)/head**.5


def main():
    p=argparse.ArgumentParser()
    p.add_argument("parent",type=Path)
    p.add_argument("checkpoint",type=Path)
    p.add_argument("--device",choices=("cpu","gpu"),default="cpu")
    a=p.parse_args()
    mx.set_default_device(mx.cpu if a.device=="cpu" else mx.gpu)
    torch.set_num_threads(1)
    parent=torch.load(a.parent,map_location="cpu",weights_only=True,mmap=True)
    saved=torch.load(a.checkpoint,map_location="cpu",weights_only=True,mmap=True)
    if sha(a.parent)!=saved["recipe"]["checkpoint"] or saved["recipe"]["mode"]!="gplinker":
        raise ValueError("Probe requires the matching checkpoint in GPLinker mode")
    state={**parent["state_dict"],**saved["state_dict"]}
    w={k:mx.array(v.numpy(),dtype=mx.float32) for k,v in state.items()}
    cfg=parent["config"]
    ids=np.array([[101,3221,1429,1259,7579,102,0,0]],dtype=np.int32)
    mask=(ids>0).astype(np.int32)
    token_type=np.zeros_like(ids)
    tag=backbone.encode(mx.array(ids),mx.array(mask),mx.array(token_type),w,cfg)
    parts=[("new.pointer",16),("new.link_start",12),("new.link_end",12)]
    may=[pointer(tag,w,path,10,head) for path,head in parts]
    mx.eval(may)
    original=Model(cfg,"gplinker").eval()
    original.load_state_dict(state,strict=True)
    with torch.no_grad():
        ref=original(*(torch.from_numpy(x).long() for x in (ids,mask,token_type)))[-3:]
    errors={name:float(np.abs(np.array(m)-r.numpy()).max()) for (name,_),m,r in zip(parts,may,ref)}
    if max(errors.values())>.002:
        raise ValueError(errors)
    print(json.dumps(dict(device=a.device,maxAbs=errors,verified=True),indent=2))


if __name__=="__main__":
    main()
