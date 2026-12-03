"""Save or restore the trained RBT3 parameters without duplicating untouched weights."""
import argparse
from pathlib import Path
import torch


def main():
    p=argparse.ArgumentParser()
    p.add_argument("mode",choices=("create","restore"))
    for key in ("base","input","output"):
        p.add_argument(key,type=Path)
    a=p.parse_args()
    base=torch.load(a.base,map_location="cpu",weights_only=True)
    value=torch.load(a.input,map_location="cpu",weights_only=True)
    if base["metadata"]!=value["metadata"]["base"] or base["config"]!=value["config"]:
        raise ValueError("Checkpoint base does not match the model's recorded lineage")
    original=base["state_dict"]
    current=value["state_dict"]
    if a.mode=="create":
        if not original.keys()<=current.keys():
            raise ValueError("New checkpoint deleted inherited weights")
        merged={k:v for k,v in current.items() if k not in original or not torch.equal(original[k],v)}
    else:
        merged={**original,**current}
    torch.save({**value,"state_dict":merged},a.output)
    print(f"{len(merged)} tensors, {a.output.stat().st_size} bytes")


if __name__=="__main__":
    main()
