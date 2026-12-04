"""Replay a frozen, source-blind character-sequence checkpoint on one suite."""
import argparse
import gzip
import json
from pathlib import Path

import pycrfsuite

from sequence_crf import canon, fingerprints, predict, read


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("checkpoint", type=Path)
    cli.add_argument("corpus", type=Path)
    cli.add_argument("suite", type=Path)
    cli.add_argument("suite_hash")
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    recipe = json.loads((args.checkpoint / "recipe.json").read_text())
    if fingerprints(args.suite) != args.suite_hash or fingerprints(args.corpus) != recipe["corpus"] or recipe["usesSource"]:
        raise ValueError("Unexpected checkpoint lineage or test data checksum")
    rows = read(args.suite)
    known = {canon(row["text"]) for row in read(args.corpus) if row["split"] == "train"}
    if any(canon(row["text"]) in known for row in rows):
        raise ValueError("Evaluation intersects training")
    taggers = {}
    for name in ("joint", "role", "field"):
        path = args.checkpoint / f"{name}.crfsuite"
        if fingerprints(path) != recipe["models"][name]["sha256"]:
            raise ValueError(f"Inconsistent checkpoint for {name}")
        tagger = pycrfsuite.Tagger()
        tagger.open(str(path))
        taggers[name] = tagger
    predictions = [predict(row, set(recipe["featureLexicon"]), taggers, False) for row in rows]
    result = {"hash": args.suite_hash, "checkpoint": fingerprints(args.checkpoint / "recipe.json"),
              "corpus": recipe["corpus"], "predictions": predictions}
    with gzip.open(args.output, "wt", encoding="utf-8") as writer:
        json.dump(result, writer, ensure_ascii=False, separators=(",", ":"))
        writer.write("\n")
    print(len(rows), "messages replayed")


if __name__ == "__main__":
    main()
