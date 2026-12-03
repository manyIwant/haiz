"""Restore a distributable R10 checkpoint without changing any tensor."""
import argparse
from pathlib import Path

import torch

from features import sha
from heads import Model


def main():
    p=argparse.ArgumentParser()
    for name in ("parent","checkpoint","output"):
        p.add_argument(name,type=Path)
    a=p.parse_args()
    parent=torch.load(a.parent,map_location="cpu",weights_only=True,mmap=True)
    incoming=torch.load(a.checkpoint,map_location="cpu",weights_only=True,mmap=True)
    if sha(a.parent)!=incoming["recipe"]["checkpoint"] or parent["config"]!=incoming["config"]:
        p.error("Parent weights or config differ")
    merged={**parent["state_dict"],**incoming["state_dict"]}
    model=Model(parent["config"],incoming["recipe"]["mode"])
    model.load_state_dict(merged,strict=True)
    torch.save({**incoming,"state_dict":merged},a.output)
    actual=torch.load(a.output,map_location="cpu",weights_only=True,mmap=True)
    if not all(torch.equal(value,actual["state_dict"][name]) for name,value in merged.items()):
        raise RuntimeError("Lossless restore check failed")
    print(f"{len(merged)} tensors verified")


if __name__=="__main__":
    torch.set_num_threads(1)
    main()
