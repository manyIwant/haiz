"""Replay a locked executable-scope head on history proposals for route calibration."""
import argparse
import gzip
import json
from pathlib import Path

import onnxruntime as ort
import torch

from contextual_polarity import bundle, encode
from sequence_crf import fingerprints
from train_executable_scope import Head, run


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for name in ("encoder", "model", "raw", "tokens", "historical_frames", "output"):
        cli.add_argument(name, type=Path)
    args = cli.parse_args()
    recipe = json.loads((args.model / "recipe.json").read_bytes())
    checkpoint = args.model / "mixed" / "best.pt"
    if fingerprints(args.encoder) != recipe["encoder"] or fingerprints(checkpoint) != recipe["models"]["mixed"]["checkpoint"]:
        raise ValueError("Scope replay model lineage differs")
    rows, tokens = bundle(args.raw, args.tokens)
    with gzip.open(args.historical_frames, "rt") as file:
        frames = json.load(file)
    if (frames["data"] != fingerprints(args.raw) or frames["encoder"] != recipe["encoder"] or
        [(row["id"], row["text"]) for row in frames["rows"]] != [(row["id"], row["text"]) for row in rows]):
        raise ValueError("Scope history lineage differs")
    routes = [{"outputs": {"Local-Edit": {"frames": item["frames"][0]}}} for item in frames["rows"]]
    torch.set_num_threads(2)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    encoder = ort.InferenceSession(str(args.encoder), options, providers=["CPUExecutionProvider"])
    features, uncovered = encode(encoder, tokens)
    if uncovered:
        raise ValueError("Uncovered historical character")
    model = Head()
    model.load_state_dict(torch.load(checkpoint, weights_only=True)["model"])
    model.eval()
    summary, replay = run(model, rows, features, routes)
    result = {"data": frames["data"], "model": fingerprints(checkpoint),
              "candidate": fingerprints(args.historical_frames), "review": summary, "rows": replay}
    with gzip.open(args.output, "wt") as file:
        json.dump(result, file, ensure_ascii=False)


if __name__ == "__main__":
    main()
