"""Convert joint-head predictions into the existing source-aware Unified evaluation format."""
import argparse
import json
from pathlib import Path


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("results",type=Path)
    cli.add_argument("output",type=Path)
    cli.add_argument("--mode",choices=("linked","spans","near"),required=True)
    cli.add_argument("--consensus",type=Path,help="Require the same task/condition/action span tuple from the control")
    route=cli.add_mutually_exclusive_group()
    route.add_argument("--field-only",action="store_true",help="Only enrich an existing task from matching evidence")
    route.add_argument("--merge-fragments",action="store_true",help="Merge one supported conditional task split into fragments")
    args=cli.parse_args()
    if (args.field_only or args.merge_fragments) and not args.consensus:
        cli.error("Structural condition experiments require the control predictions")
    raw=json.loads(args.results.read_bytes())
    meta=raw["metadata"]
    if args.mode=="linked" and not meta["linkLossWeight"]:
        raise ValueError("The no-link control has no trained relation scorer")
    suites={name:{"hash":suite["hash"],"messages":suite["variants"][args.mode]["messages"]}
            for name,suite in raw["eval"].items()}
    if args.consensus:
        control=json.loads(args.consensus.read_bytes())
        keys=("s","e")
        def identity(proposal):
            return tuple(span[k] for span in (proposal,proposal["condition"],proposal["action"]) for k in keys)
        for name,suite in suites.items():
            other=control["eval"][name]
            if other["hash"]!=suite["hash"] or control["metadata"]["checkpointSha256"]!=meta["checkpointSha256"]:
                raise ValueError("Control and linked head must share the frozen data and encoder")
            for a,b in zip(suite["messages"],other["variants"]["spans"]["messages"],strict=True):
                if a["id"]!=b["id"] or a["text"]!=b["text"]:
                    raise ValueError("Comparison cases do not align")
                agreed={identity(p) for p in b["proposals"]}
                a["proposals"]=[p for p in a["proposals"] if identity(p) in agreed]
    projected={"modelSha256":meta["checkpointSha256"],"vocabSha256":meta["vocabSha256"],
               "dataSha256":meta["trainingSha256"],"epoch":raw["epoch"],"mode":args.mode,
               "consensus":bool(args.consensus),"fieldOnly":args.field_only,"mergeFragments":args.merge_fragments,"eval":suites}
    args.output.write_text(json.dumps(projected,ensure_ascii=False,separators=(",",":"))+"\n")


if __name__=="__main__":
    main()
