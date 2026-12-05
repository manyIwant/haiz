"""Run the pinned open binary cross-encoder against annotated task hypotheses."""
import argparse
from collections import Counter, defaultdict
import csv
import hashlib
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

REVISION = "414e20d3dcea7913b217342cb7913bfde65a6537"


def fingerprint(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


class Entailment:
    def __init__(self, location):
        recorded = {}
        for line in (location / "SHA256SUMS").read_text().splitlines():
            sha, name = line.split()
            recorded[Path(name).name] = sha
        self.assets = {}
        for name in ("config.json", "tokenizer.json", "model_quantized.onnx"):
            self.assets[name] = fingerprint(location / name)
            if self.assets[name] != recorded.get(name):
                raise ValueError(f"Mismatch against publisher digest: {name}")
        config = json.loads((location / "config.json").read_bytes())
        self.labels = config["label2id"]
        if self.labels != {"not_entailment": 0, "entailment": 1}:
            raise ValueError("Unexpected entailment labels")
        settings = ort.SessionOptions()
        settings.intra_op_num_threads = 2
        self.model = ort.InferenceSession(str(location / "model_quantized.onnx"), settings,
                                          providers=["CPUExecutionProvider"])
        self.tokenizer = Tokenizer.from_file(str(location / "tokenizer.json"))
        self.tokenizer.enable_padding(pad_id=config["pad_token_id"])
        self.tokenizer.enable_truncation(max_length=256)
        self.inputs = {entry.name for entry in self.model.get_inputs()}

    def infer(self, examples):
        result = []
        for i in range(0, len(examples), 16):
            part = examples[i:i+16]
            encoded = self.tokenizer.encode_batch([(entry["premise"], entry["hypothesis"]) for entry in part])
            values = {"input_ids": [item.ids for item in encoded],
                      "attention_mask": [item.attention_mask for item in encoded],
                      "token_type_ids": [item.type_ids for item in encoded]}
            if not self.inputs.issubset(values):
                raise ValueError(f"Unexpected model inputs: {self.inputs - values.keys()}")
            logits = self.model.run(None, {k: np.asarray(values[k], dtype=np.int64) for k in self.inputs})[0]
            for row, scores in zip(part, logits.tolist(), strict=True):
                result.append({**row, "logits": scores, "margin": scores[1] - scores[0]})
        return result


def evaluate(rows):
    count = Counter()
    pairs = defaultdict(list)
    for row in rows:
        label = row["label"] == "entailment"
        guess = row["margin"] >= 0
        count.update({"total": 1, "correct": int(label == guess), "trueSupport": int(label),
                      "missedSupport": int(label and not guess),
                      "falseSupport": int(guess and not label),
                      "contradictions": int(row["label"] == "contradiction"),
                      "contradictionAsSupport": int(row["label"] == "contradiction" and guess),
                      "neutral": int(row["label"] == "neutral"),
                      "neutralAsSupport": int(row["label"] == "neutral" and guess)})
        pairs[row["pair"]].append(row)
    for pair in pairs.values():
        positive = [row["margin"] for row in pair if row["label"] == "entailment"]
        negative = [row["margin"] for row in pair if row["label"] != "entailment"]
        if len(positive) != 1 or len(negative) != 1 or len({row["premise"] for row in pair}) != 1:
            raise ValueError("Expected one entailed claim, one contrast and shared premise in each pair")
        count.update({"pairs": 1, "pairWithinOrder": int(positive[0] > negative[0])})
    return dict(count)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("model", type=Path)
    cli.add_argument("fixture", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    lines = [line for line in args.fixture.read_text(encoding="utf-8").splitlines() if line and not line.startswith("#")]
    examples = list(csv.DictReader(lines, fieldnames=("pair", "label", "premise", "hypothesis"), delimiter="\t"))
    if not examples or any(row["label"] not in {"entailment", "neutral", "contradiction"} for row in examples):
        raise ValueError("Expected a frozen entailment contrast fixture")
    model = Entailment(args.model)
    direct = model.infer(examples)
    result = {"revision": REVISION, "inputs": fingerprint(args.fixture), "assets": model.assets,
              "runtime": ort.__version__, "metrics": evaluate(direct), "predictions": direct}
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result["metrics"]), flush=True)


if __name__ == "__main__":
    main()
