"""Summarize paired context changes without counting text variants as independent notices."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path


def load(path):
    with gzip.open(path, "rt", encoding="utf-8") as stream:
        return json.load(stream)


def summary(control, variant, allowed, selected="Local-Edit"):
    left = control["sets"]["prospective"]
    right = variant["sets"]["prospective"]
    changed_outputs = changed_review = revision = correct = removed = 0
    for before, after in zip(left, right, strict=True):
        a, b = before["row"], after["row"]
        if a.keys() != b.keys() or any(a[key] != b[key] for key in a.keys() - allowed):
            raise ValueError(f"Intervention changed fixture data for {before['id']!r}")
        if before["id"] != after["id"]:
            raise ValueError("Paired notification IDs differ")
        changed_outputs += before["outputs"][selected]["frames"] != after["outputs"][selected]["frames"]
        changed_review += before["needsReview"][selected] != after["needsReview"][selected]
        old, new = before["measures"][selected], after["measures"][selected]
        correct += new["history"][0]
        revision += new["history"][0] > old["history"][0]
        removed += new["history"][0] < old["history"][0]
    return {"old": control["summary"]["prospective"]["metrics"][selected],
            "new": variant["summary"]["prospective"]["metrics"][selected],
            "changedOutputs": changed_outputs, "changedReview": changed_review,
            "verifiedHistory": correct, "historyImproved": revision, "historyRegressed": removed}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("mode", choices=["source", "history"])
    cli.add_argument("directory", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    if args.mode == "source":
        pairs = {name: ("confirmed-teacher", name) for name in ("unconfirmed", "hinted-teacher", "confirmed-peer")}
        left, right = ("unconfirmed", "hinted-teacher")
        pairs["hint-alone"] = (left, right)
        allowed = {"sender", "senderContext"}
    else:
        pairs = {file.name.removesuffix("-legacy.results.gz"):
                 (file.name.removesuffix(".results.gz"), file.name.replace("-legacy.results.gz", "-corrected"))
                 for file in args.directory.glob("*-legacy.results.gz")}
        allowed = {"events", "now"}
    if not pairs:
        raise ValueError("No counterfactual results were provided")
    results = {}
    for name, (old, new) in sorted(pairs.items()):
        left = args.directory / (old + ".results.gz")
        right = args.directory / (new + ".results.gz")
        results[name] = {**summary(load(left), load(right), allowed),
                         "inputs": {file.name: hashlib.sha256(file.read_bytes()).hexdigest() for file in (left, right)}}
    args.output.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
