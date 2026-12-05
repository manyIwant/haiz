"""Add training-only synthetic edits to a locked historical fit/development split."""
import argparse
import gzip
import json
from pathlib import Path

from sequence_crf import canon, fingerprints


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for field in ("history", "history_raw", "augmented", "augmented_raw", "output", "output_raw"):
        cli.add_argument(field, type=Path)
    args = cli.parse_args()
    original_raw = args.history_raw.read_bytes()
    addition_raw = args.augmented_raw.read_bytes()
    with gzip.open(args.history, "rt") as file:
        historical = json.load(file)
    with gzip.open(args.augmented, "rt") as file:
        extra = json.load(file)
    for key in ("encoder", "locked"):
        if historical["lineage"][key] != extra["lineage"][key]:
            raise ValueError("Augmented edit lineage differs")
    original = historical["suites"]["dev"]
    additions = extra["suites"]["dev"]
    existing_ids = {row["id"] for row in original}
    existing_texts = {canon(row["text"]) for row in original}
    existing_groups = {row["group"] for row in original}
    if any(row["split"] != "fit" or row["id"] in existing_ids or canon(row["text"]) in existing_texts
           or row["group"] in existing_groups for row in additions):
        raise ValueError("Augmented fitting data overlaps a historical split")
    for raw, rows in ((original_raw, original), (addition_raw, additions)):
        if [(row["id"],row["text"]) for row in rows] != [
                (entry["id"],entry["text"]) for line in raw.splitlines() for entry in (json.loads(line),)]:
            raise ValueError("Edit data does not match corresponding raw rows")
    historical["lineage"]["augmentation"] = fingerprints(args.augmented)
    historical["suites"]["dev"] += additions
    with gzip.open(args.output, "wt", encoding="utf-8") as file:
        json.dump(historical, file, ensure_ascii=False)
    args.output_raw.write_bytes(original_raw.rstrip(b"\n") + b"\n" + addition_raw)


if __name__ == "__main__":
    main()
