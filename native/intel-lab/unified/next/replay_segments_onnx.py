"""Replay the verified exported segment head with the shared frozen Android encoder."""
import argparse
import gzip
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort

from contextual_polarity import HIDDEN, R9_SHA, bundle, encode
from sequence_crf import fingerprints, utf16_offsets
from train_segments import N_BEST, best_paths, evidence, structure


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("encoder", type=Path)
    cli.add_argument("encoder_recipe", type=Path)
    cli.add_argument("head", type=Path)
    cli.add_argument("head_recipe", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--suite", nargs=3, action="append", required=True, metavar=("NAME", "JSONL", "TOKENS"))
    args = cli.parse_args()
    graph = json.loads(args.encoder_recipe.read_text())
    head = json.loads(args.head_recipe.read_text())
    if graph["r9"] != R9_SHA or graph["graph"] != fingerprints(args.encoder) or head["sha256"] != fingerprints(args.head):
        raise ValueError("ONNX replay lineage differs")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    encoder = ort.InferenceSession(str(args.encoder), options, providers=["CPUExecutionProvider"])
    decoder = ort.InferenceSession(str(args.head), options, providers=["CPUExecutionProvider"])
    if HIDDEN not in {out.name for out in encoder.get_outputs()} or len({name for name, _, _ in args.suite}) != len(args.suite):
        raise ValueError("Missing shared feature output or repeated suites")
    result = {"encoder": graph["graph"], "r9": graph["r9"], "head": head["sha256"], "eval": {}}
    for name, data, tokens in args.suite:
        rows, encoded = bundle(Path(data), Path(tokens))
        features, uncovered = encode(encoder, encoded)
        records = []
        for row, matrix in zip(rows, features, strict=True):
            span_scores, field_scores = decoder.run(None, {"features": matrix[None, :, :]})
            unscaled = field_scores[0]
            weight = np.exp(unscaled - unscaled.max(axis=1, keepdims=True))
            fields = evidence(row["text"], utf16_offsets(row["text"]), weight / weight.sum(axis=1, keepdims=True))
            plans = [{"score": score, **structure(row, fields, path)}
                     for score, path in best_paths(span_scores[0], N_BEST)]
            records.append({"id": row["id"], "text": row["text"], "plans": plans})
        result["eval"][name] = {"hash": fingerprints(Path(data)), "uncovered": uncovered, "rows": records}
        print(name, len(records), flush=True)
    with gzip.open(args.output, "wt", encoding="utf-8") as writer:
        json.dump(result, writer, ensure_ascii=False, separators=(",", ":"))
        writer.write("\n")


if __name__ == "__main__":
    main()
