"""Replay the frozen attachment head on actual upstream predictions."""
import argparse
import gzip
import json
from pathlib import Path

import onnxruntime as ort
import torch

from contextual_polarity import bundle, encode
from sequence_crf import fingerprints
from train_attachment import ParentHead, examples, predict


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("encoder", type=Path)
    cli.add_argument("model", type=Path)
    cli.add_argument("routes", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--suite", action="append", nargs=3, required=True, metavar=("NAME", "JSONL", "TOKENS"))
    args = cli.parse_args()
    recipe = json.loads((args.model / "recipe.json").read_bytes())
    checkpoint = args.model / "contextual" / "best.pt"
    if recipe["encoder"] != fingerprints(args.encoder):
        raise ValueError("Attachment encoder lineage differs")
    state = torch.load(checkpoint, weights_only=True)
    model = ParentHead(state["contextual"])
    model.load_state_dict(state["model"])
    with gzip.open(args.routes, "rt") as file:
        routes = json.load(file)
    torch.set_num_threads(2)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    encoder = ort.InferenceSession(str(args.encoder), options, providers=["CPUExecutionProvider"])
    result = {"routes": fingerprints(args.routes), "checkpoint": fingerprints(checkpoint),
              "threshold": recipe["models"]["contextual"]["safeThreshold"], "suites": {}}
    for name, raw, tokens in args.suite:
        rows, encoded = bundle(Path(raw), Path(tokens))
        upstream = routes["sets"][name]
        if [(item["id"], item["row"]["text"]) for item in upstream] != [(row["id"], row["text"]) for row in rows]:
            raise ValueError("Notification lineage differs for " + name)
        features, uncovered = encode(encoder, encoded)
        if uncovered:
            raise ValueError("Uncovered character in attachment replay")
        outputs = []
        for row, item, matrix in zip(rows, upstream, features, strict=True):
            entries = list(examples(row, matrix, item["outputs"]["Local-Edit"]["frames"]))
            outputs.append({"id": row["id"], "logits": [{"index": entry[0], "options": entry[1], "scores": scores}
                           for entry, scores in zip(entries, predict(model, entries), strict=True)]})
        result["suites"][name] = outputs
    with gzip.open(args.output, "wt", encoding="utf-8") as file:
        json.dump(result, file, ensure_ascii=False)


if __name__ == "__main__":
    main()
