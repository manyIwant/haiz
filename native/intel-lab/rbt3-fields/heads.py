"""Field heads sharing the existing RBT3 Encoder and all legacy outputs."""
from pathlib import Path
import sys

import torch
from torch import nn

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"exp4-continuation"))
from model import Student
from vendor.global_point import EfficientGlobalPointer, GlobalPointer

TYPES=("action","object","time","requirement","audience","negative","condition","target","location","exemption")
MODE=("bio","bioes","edges","span","biaffine","gp","egp","gplinker","ud-gp","ud-linker")
EXTRA={
    "bio":("r10_tags",),"bioes":("r10_tags",),
    "edges":("r10_start","r10_end"),"span":("r10_spans",),"biaffine":("r10_spans",),
    "gp":("r10_spans",),"egp":("r10_spans",),"gplinker":("r10_spans","r10_link_start","r10_link_end"),
    "ud-gp":("r10_spans",),"ud-linker":("r10_spans","r10_link_start","r10_link_end"),
}


class SpanHead(nn.Module):
    def __init__(self, width, mode):
        super().__init__()
        self.mode=mode
        n=len(TYPES)
        if mode in ("bio","bioes"):
            self.tags=nn.Linear(width,1+n*(2 if mode=="bio" else 4))
        elif mode=="edges":
            self.endpoints=nn.Linear(width,2*n)
        elif mode in ("span","biaffine"):
            self.start=nn.Linear(width,48)
            self.end=nn.Linear(width,48)
            self.affine=nn.Linear(48,n)
            if mode=="biaffine":
                self.bilinear=nn.Parameter(torch.empty(n,48,48))
                nn.init.xavier_uniform_(self.bilinear)
        elif mode=="egp":
            self.pointer=EfficientGlobalPointer(width,n,32,RoPE=False,tril_mask=False)
        else:
            self.pointer=GlobalPointer(width,n,16,RoPE=False,tril_mask=False)
        if "linker" in mode:
            self.link_start=GlobalPointer(width,n,12,RoPE=False,tril_mask=False)
            self.link_end=GlobalPointer(width,n,12,RoPE=False,tril_mask=False)

    def forward(self,h):
        if self.mode in ("bio","bioes"):
            return (self.tags(h),)
        if self.mode=="edges":
            return self.endpoints(h).chunk(2,dim=-1)
        if self.mode in ("span","biaffine"):
            q,k=self.start(h),self.end(h)
            features=torch.tanh(q[:,:,None,:]+k[:,None,:,:])
            value=self.affine(features).permute(0,3,1,2)
            if self.mode=="biaffine":
                value=value+torch.einsum("bim,hmn,bjn->bhij",q,self.bilinear,k)/48**.5
            return (value,)
        value=self.pointer(h)
        if hasattr(self,"link_start"):
            return value,self.link_start(h),self.link_end(h)
        return (value,)


class Model(Student):
    def __init__(self, config, mode):
        super().__init__(True,config)
        self.new=SpanHead(config["hidden_size"],mode)

    def forward(self,input_ids,attention_mask,token_type_ids):
        h=self.enc(input_ids,attention_mask=attention_mask,token_type_ids=token_type_ids).last_hidden_state
        h=self.drop(h)
        first=h[:,0]
        inherited=(self.role(first),self.kind(first),self.bound(h),self.struct(h),self.field(h),self.shared(h),
                   self.query(h),self.key(h),self.history(first))
        return (*inherited,*self.new(h))
