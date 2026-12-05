"""Sample a training-only synthetic bank for mining actual residual engine errors."""
import argparse
from collections import defaultdict
from pathlib import Path
import random
import json

from sequence_crf import canon, fingerprints


def rows(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("corpus", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("recipe", type=Path)
    cli.add_argument("--exclude", nargs="+", type=Path, required=True)
    cli.add_argument("--per-kind", type=int, default=48)
    args = cli.parse_args()
    seen = {canon(row["text"]) for path in args.exclude for row in rows(path)}
    groups = {row["group"] for path in args.exclude for row in rows(path)}
    available = defaultdict(list)
    for row in rows(args.corpus):
        if (row["split"] == "train" and row["sender"] == "official" and row["id"].startswith("aug-")
                and row["group"] not in groups and canon(row["text"]) not in seen):
            available[row["id"].split("-")[1]].append(row)
    if len(available) < 2 or args.per_kind < 1:
        raise ValueError("Need positive sampling budget and several authored types")
    rng = random.Random(817)
    selected = []
    counts = {}
    for key, options in sorted(available.items()):
        num = min(args.per_kind, len(options))
        counts[key] = num
        for row in rng.sample(options, num):
            selected.append({**row,"split":"fit","senderContext":{"state":"confirmed","assignment":{"role":"teacher"}},
                             "now":"2026-11-30T16:00:00+08:00","events":[],"target":None})
    if len({canon(row["text"]) for row in selected}) != len(selected):
        raise ValueError("Duplicate notices inside the synthetic edit bank")
    args.output.write_text("".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n" for row in selected),
                           encoding="utf-8")
    args.recipe.write_text(json.dumps({"seed":817,"counts":counts,"data":fingerprints(args.output),
                           "source":fingerprints(args.corpus),"excluded":[fingerprints(path) for path in args.exclude]},
                           indent=2) + "\n")
    print(counts, len(selected), fingerprints(args.output))


if __name__ == "__main__":
    main()
