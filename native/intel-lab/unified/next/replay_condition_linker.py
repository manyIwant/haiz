"""Replay a fixed learned span/edge checkpoint under one scoring configuration."""
import argparse
from pathlib import Path
import json

import torch

from conditional_proposals import BertTokenizerFast, Student, digest, encode, rows
from link_conditions import ConditionLinker, calibrate, check_split, evaluation, infer


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("parent",type=Path)
    cli.add_argument("vocab",type=Path)
    cli.add_argument("train",type=Path)
    cli.add_argument("checkpoint",type=Path)
    cli.add_argument("output",type=Path)
    cli.add_argument("--suite",nargs=2,action="append",required=True)
    cli.add_argument("--mode",choices=("near","linked","spans"),default="near")
    args=cli.parse_args()
    saved=torch.load(args.checkpoint,map_location="cpu",weights_only=True)
    meta=saved["metadata"]
    if (digest(args.parent),digest(args.vocab),digest(args.train)) != (
            meta["checkpointSha256"],meta["vocabSha256"],meta["trainingSha256"]):
        raise ValueError("Checkpoint replay needs the complete original input lineage")
    source=rows(args.train)
    dev=[r for r in source if r["split"]=="dev"]
    check_split([r for r in source if r["split"]=="train"],dev,args.suite)
    parent=torch.load(args.parent,map_location="cpu",weights_only=True)
    encoder=Student(True,parent["config"]).eval()
    encoder.load_state_dict(parent["state_dict"],strict=True)
    tokenizer=BertTokenizerFast(vocab_file=str(args.vocab),do_lower_case=True)
    head=ConditionLinker(meta["inputSize"]).eval()
    head.load_state_dict(saved["model"],strict=True)
    modes=(args.mode,)
    dev_scores=saved["dev"]
    if args.mode not in dev_scores:
        dev_plans=infer(head,dev,encode(encoder,tokenizer,dev),modes)
        dev_scores={m:calibrate(dev,p) for m,p in dev_plans.items()}
    result={"metadata":meta,"epoch":saved["epoch"],"headCheckpointSha256":digest(args.checkpoint),
            "dev":dev_scores,"eval":evaluation(encoder,tokenizer,head,args.suite,dev_scores,modes)}
    args.output.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n")
    print(json.dumps({name:value["variants"][args.mode]["stats"] for name,value in result["eval"].items()},indent=2))


if __name__=="__main__":
    main()
