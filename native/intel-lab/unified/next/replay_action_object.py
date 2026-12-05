"""Replay the exported task-field head with an action/object-only field policy."""
import argparse
import gzip
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort

from contextual_polarity import R9_SHA, bundle, encode
from sequence_crf import fingerprints, utf16_offsets
from train_segments import evidence


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("encoder", type=Path)
    cli.add_argument("encoder_recipe", type=Path)
    cli.add_argument("field_head", type=Path)
    cli.add_argument("field_recipe", type=Path)
    cli.add_argument("training_recipe", type=Path)
    cli.add_argument("candidates", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--suite", nargs=3, action="append", required=True, metavar=("NAME", "JSONL", "TOKENS"))
    cli.add_argument("--plan-replay", type=Path, help="Save edited plans in addition to the diagnostic output")
    cli.add_argument("--selector-lineage", type=Path, help="Reuse the frozen selector's original development bundle")
    args = cli.parse_args()
    if args.plan_replay and not args.selector_lineage:
        cli.error("--plan-replay needs --selector-lineage")
    encoder_meta = json.loads(args.encoder_recipe.read_text())
    field_meta = json.loads(args.field_recipe.read_text())
    training = json.loads(args.training_recipe.read_text())
    if encoder_meta["r9"] != R9_SHA or encoder_meta["graph"] != fingerprints(args.encoder) or (
            field_meta["weights"] != fingerprints(args.field_head) or field_meta["checkpoint"] != training["checkpoint"]):
        raise ValueError("Task-field replay model lineage differs")
    with gzip.open(args.candidates, "rt", encoding="utf-8") as reader:
        structural = json.load(reader)
    if structural["encoder"] != encoder_meta["graph"] or structural["head"] != training["base"]:
        raise ValueError("Segment or task-field lineage differs")
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    encoder = ort.InferenceSession(str(args.encoder), opts, providers=["CPUExecutionProvider"])
    model = ort.InferenceSession(str(args.field_head), opts, providers=["CPUExecutionProvider"])
    result = {"recipe": {"r9": R9_SHA, "base": structural["head"], "checkpoint": training["checkpoint"],
                         "corpus": training["corpus"], "field": field_meta["weights"]}, "eval": {}}
    plan_bundle = None
    if args.plan_replay:
        with gzip.open(args.selector_lineage, "rt", encoding="utf-8") as reader:
            frozen = json.load(reader)
        if frozen["head"] != structural["head"] or frozen["encoder"] != structural["encoder"]:
            raise ValueError("Frozen selector was built from a different ONNX model")
        plan_bundle = {**structural, "field": field_meta["weights"], "eval": {"dev": frozen["eval"]["dev"]}}
    for name, path, token_path in args.suite:
        rows, tokens = bundle(Path(path), Path(token_path))
        base = structural["eval"][name]
        if base["hash"] != fingerprints(Path(path)):
            raise ValueError("Segment evidence and fixture fingerprints differ")
        features, _ = encode(encoder, tokens)
        selections, edited = [], []
        for row, source, context in zip(rows, base["rows"], features, strict=True):
            if row["id"] != source["id"] or row["text"] != source["text"]:
                raise ValueError("Mismatched candidate notification")
            text = row["text"]
            offsets = utf16_offsets(text)
            indices = {point: i for i, point in enumerate(offsets)}
            memo = {}

            def enrich(plan):
                revised = []
                for index, frame in enumerate(plan["frames"]):
                    if frame["role"] != "task":
                        revised.append(frame)
                        continue
                    begin, end = indices[frame["span"]["s"]], indices[frame["span"]["e"]]
                    if (begin, end) not in memo:
                        distance = np.arange(end - begin, dtype=np.float32)
                        edges = np.stack([distance, len(distance) - distance - 1], axis=1).clip(0, 24) / 24
                        scores = model.run(None, {"features": context[None, begin:end], "positions": edges[None]})[0][0]
                        weights = np.exp(scores - scores.max(axis=1, keepdims=True))
                        tags = evidence(text[begin:end], offsets[begin:end + 1], weights / weights.sum(axis=1, keepdims=True))
                        proposed = []
                        for field in ("action", "object"):
                            available = [f for f in tags if f["type"] == field]
                            if len(available) == 1:
                                proposed.extend(available)
                        memo[begin, end] = proposed
                    new = memo[begin, end]
                    types = {f["type"] for f in new}
                    out = {**frame, "fields": [f for f in frame["fields"] if f["type"] not in types] + new}
                    action = next((f for f in new if f["type"] == "action"), None)
                    if action:
                        out["action"] = {"evidence": action, "owner": index}
                    revised.append(out)
                return {**plan, "frames": revised}

            initial = source["plans"][0]
            refreshed = enrich(initial)
            selections.append({"id": row["id"], "text": text, "baseline": initial, "frameFields": refreshed})
            if plan_bundle is not None:
                edited.append({**source, "plans": [refreshed, *(enrich(plan) for plan in source["plans"][1:])]})
        if plan_bundle is not None:
            plan_bundle["eval"][name] = {**base, "rows": edited}
        result["eval"][name] = {"hash": base["hash"], "rows": selections}
        print(name, len(selections), "actual outputs", flush=True)
    with gzip.open(args.output, "wt", encoding="utf-8") as writer:
        json.dump(result, writer, ensure_ascii=False, separators=(",", ":"))
        writer.write("\n")
    if plan_bundle is not None:
        with gzip.open(args.plan_replay, "wt", encoding="utf-8") as writer:
            json.dump(plan_bundle, writer, ensure_ascii=False, separators=(",", ":"))
            writer.write("\n")

if __name__ == "__main__":
    main()
