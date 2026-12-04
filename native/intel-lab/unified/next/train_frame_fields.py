"""Learn action, object and condition fields conditioned on an already predicted task span."""
import argparse
import gzip
import json
from pathlib import Path
import random
import time

import numpy as np
import onnxruntime as ort
import torch
from torch import nn
from torch.nn import functional as F

from contextual_polarity import R9_SHA, bundle, encode
from sequence_crf import canon, fingerprints, gold_tags, utf16_offsets
from train_segments import SEED, TAGS, evidence

WANTED = frozenset({"action", "object", "condition"})


class FrameFieldHead(nn.Module):
    def __init__(self):
        super().__init__()
        self.input = nn.Sequential(nn.LayerNorm(768), nn.Linear(768, 64), nn.GELU(), nn.Dropout(.12))
        self.sequence = nn.GRU(66, 44, batch_first=True, bidirectional=True)
        self.label = nn.Linear(88, len(TAGS))

    def forward(self, input, positions):
        hidden, _ = self.sequence(torch.cat((self.input(input), positions), dim=-1))
        return self.label(hidden)


def features(matrix):
    z = torch.from_numpy(matrix)
    distance = torch.arange(len(z), dtype=torch.float32)
    edge = torch.stack((distance.clamp(max=24), (len(z) - 1 - distance).clamp(max=24)), dim=1) / 24
    return z[None], edge[None]


def annotations(rows, matrices):
    items = []
    for row, matrix in zip(rows, matrices, strict=True):
        mapping = {p: i for i, p in enumerate(utf16_offsets(row["text"]))}
        _, tags, _ = gold_tags(row)
        for frame in row["frames"]:
            if frame["role"] != "task":
                continue
            start, stop = mapping[frame["s"]], mapping[frame["e"]]
            labels = [TAGS.index(tag) if tag[2:] in WANTED else 0 for tag in tags[start:stop]]
            items.append((matrix[start:stop], labels))
    return items


def batch(rows):
    lengths = [len(matrix) for matrix, _ in rows]
    width = max(lengths)
    inputs, positions = torch.zeros(len(rows), width, 768), torch.zeros(len(rows), width, 2)
    labels = torch.full((len(rows), width), -100, dtype=torch.long)
    for i, (matrix, gold) in enumerate(rows):
        features_, positions_ = features(matrix)
        inputs[i, :len(matrix)] = features_[0]
        positions[i, :len(matrix)] = positions_[0]
        labels[i, :len(matrix)] = torch.tensor(gold)
    return inputs, positions, labels, lengths


def packed_logits(model, inputs, positions, lengths):
    # Padded positions should not enter the backwards GRU state.
    encoded = torch.cat((model.input(inputs), positions), dim=-1)
    packed = nn.utils.rnn.pack_padded_sequence(encoded, lengths, batch_first=True, enforce_sorted=False)
    hidden, _ = model.sequence(packed)
    sequence, _ = nn.utils.rnn.pad_packed_sequence(hidden, batch_first=True, total_length=inputs.shape[1])
    return model.label(sequence)


@torch.inference_mode()
def dev_loss(model, dev):
    model.eval()
    loss = 0.
    for i in range(0, len(dev), 16):
        data, positions, labels, lengths = batch(dev[i:i + 16])
        logits = packed_logits(model, data, positions, lengths)
        loss += float(F.cross_entropy(logits.transpose(1, 2), labels, ignore_index=-100, reduction="sum"))
    return loss / sum(len(label) for _, label in dev)


@torch.inference_mode()
def infer(model, row, matrix, plan):
    chars = utf16_offsets(row["text"])
    indexes = {p: i for i, p in enumerate(chars)}
    frames = []
    for frame in plan["frames"]:
        if frame["role"] != "task":
            frames.append(frame)
            continue
        span = frame["span"]
        start, end = indexes[span["s"]], indexes[span["e"]]
        token, pos = features(matrix[start:end])
        scores = model(token, pos)[0].softmax(-1).numpy()
        new = [f for f in evidence(row["text"][start:end], chars[start:end + 1], scores) if f["type"] in WANTED]
        old = frame["fields"]
        fields = [f for f in old if f["type"] not in WANTED or not any(p["type"] == f["type"] for p in new)]
        fields.extend(new)
        frames.append({**frame, "fields": fields})
    return {**plan, "frames": frames}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("encoder", type=Path)
    cli.add_argument("encoder_recipe", type=Path)
    cli.add_argument("corpus", type=Path)
    cli.add_argument("tokens", type=Path)
    cli.add_argument("candidates", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--suite", nargs=3, action="append", required=True, metavar=("NAME", "JSONL", "TOKENS"))
    cli.add_argument("--epochs", type=int, default=8)
    args = cli.parse_args()
    graph = json.loads(args.encoder_recipe.read_text())
    if graph["r9"] != R9_SHA or graph["graph"] != fingerprints(args.encoder):
        raise ValueError("Expected verified shared R9 graph")
    with gzip.open(args.candidates, "rt", encoding="utf-8") as reader:
        proposals = json.load(reader)
    if proposals["encoder"] != graph["graph"] or proposals["r9"] != graph["r9"]:
        raise ValueError("Candidate encoder lineage differs")
    rows, tokens = bundle(args.corpus, args.tokens)
    fit = [i for i, row in enumerate(rows) if row["split"] == "train"]
    dev = [i for i, row in enumerate(rows) if row["split"] == "dev"]
    held_out = {name: bundle(Path(raw), Path(bundle_path)) for name, raw, bundle_path in args.suite}
    used = {canon(rows[i]["text"]) for i in fit + dev}
    if any(canon(row["text"]) in used for examples, _ in held_out.values() for row in examples):
        raise ValueError("Task-field holdout overlaps training or development")
    args.output.mkdir(parents=True, exist_ok=False)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    encoder = ort.InferenceSession(str(args.encoder), options, providers=["CPUExecutionProvider"])
    training, _ = encode(encoder, [tokens[i] for i in fit + dev])
    train = annotations([rows[i] for i in fit], training[:len(fit)])
    development = annotations([rows[i] for i in dev], training[len(fit):])
    torch.set_num_threads(2)
    torch.manual_seed(SEED)
    rng = random.Random(SEED)
    model = FrameFieldHead()
    optimizer = torch.optim.AdamW(model.parameters(), lr=.0018, weight_decay=.03)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, args.epochs, eta_min=.0002)
    recipe = {"train": len(train), "dev": len(development), "messages": [len(fit), len(dev)], "seed": SEED,
              "torch": str(torch.__version__), "epochs": args.epochs, "encoder": graph["graph"], "r9": R9_SHA,
              "corpus": fingerprints(args.corpus), "tokens": fingerprints(args.tokens), "base": proposals["head"],
              "parameters": sum(param.numel() for param in model.parameters())}
    best = (float("inf"), 0)
    logs = []
    ordered = sorted(train, key=lambda entry: len(entry[0]))
    started = time.monotonic()
    for epoch in range(1, args.epochs + 1):
        model.train()
        groups = [ordered[start:start + 80] for start in range(0, len(ordered), 80)]
        batches = []
        for group in groups:
            rng.shuffle(group)
            batches.extend(group[start:start + 16] for start in range(0, len(group), 16))
        rng.shuffle(batches)
        total = 0.
        for examples in batches:
            x, pos, y, ln = batch(examples)
            optimizer.zero_grad(set_to_none=True)
            logits = packed_logits(model, x, pos, ln)
            loss = F.cross_entropy(logits.transpose(1, 2), y, ignore_index=-100)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 3.)
            optimizer.step()
            total += float(loss.detach())
        scheduler.step()
        compare = dev_loss(model, development)
        logs.append({"epoch": epoch, "loss": total / len(batches), "dev": compare})
        print(json.dumps(logs[-1]), flush=True)
        payload = {"recipe": recipe, "state": model.state_dict(), "optimizer": optimizer.state_dict(),
                   "scheduler": scheduler.state_dict(), "torchRng": torch.get_rng_state(), "pythonRng": rng.getstate(),
                   "epoch": epoch, "logs": logs}
        torch.save(payload, args.output / "last.pt")
        if compare < best[0]:
            best = (compare, epoch)
            torch.save(payload, args.output / "best.pt")
    checkpoint = torch.load(args.output / "best.pt", map_location="cpu", weights_only=True)
    model.load_state_dict(checkpoint["state"])
    model.eval()
    outputs = {}
    for name, (test, windows) in held_out.items():
        predicted = proposals["eval"][name]["rows"]
        encoded, _ = encode(encoder, windows)
        batch_output = []
        for row, matrix, entry in zip(test, encoded, predicted, strict=True):
            if row["id"] != entry["id"] or row["text"] != entry["text"]:
                raise ValueError("Replay case differs")
            baseline = entry["plans"][0]
            refreshed = infer(model, row, matrix, baseline)
            batch_output.append({"id": row["id"], "text": row["text"], "baseline": baseline, "frameFields": refreshed})
        outputs[name] = {"hash": proposals["eval"][name]["hash"], "rows": batch_output}
        print(name, len(batch_output), "actual outputs", flush=True)
    recipe.update(best=best[1], checkpoint=fingerprints(args.output / "best.pt"), logs=logs,
                  seconds=time.monotonic() - started, inputs={name: fingerprints(Path(raw)) for name, raw, _ in args.suite})
    (args.output / "recipe.json").write_text(json.dumps(recipe, indent=2) + "\n")
    with gzip.open(args.output / "predictions.gz", "wt", encoding="utf-8") as writer:
        json.dump({"recipe": recipe, "eval": outputs}, writer, ensure_ascii=False, separators=(",", ":"))
        writer.write("\n")


if __name__ == "__main__":
    main()
