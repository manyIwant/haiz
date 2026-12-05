"""Distinguish executable and non-executable character ranges inside overmerged candidates."""
import argparse
from collections import Counter
import gzip
import json
from pathlib import Path
import random

import numpy as np
import onnxruntime as ort
import torch
from torch import nn
from torch.nn import functional as F

from contextual_polarity import R9_SHA, bundle, encode
from sequence_crf import canon, fingerprints, utf16_offsets
from train_segments import SEED

ROLES = ("other", "task", "negation", "defer", "conditional_exemption", "completed_exemption", "uncertain")
BLOCKS = {"cancel", "reschedule"}


def annotations(row, matrix):
    indexes = {p: i for i, p in enumerate(utf16_offsets(row["text"]))}
    labels = np.zeros(len(matrix), dtype=np.int64)
    frames = []
    for frame in row["frames"]:
        start, end = indexes[frame["s"]], indexes[frame["e"]]
        role = frame["role"]
        label = ROLES.index(role) if role in ROLES else 0
        labels[start:end] = label
        frames.append((start, end, role))
    return indexes, labels, frames


def windows(row, matrix, mixed):
    _, labels, frames = annotations(row, matrix)
    for s, e, role in frames:
        if role not in BLOCKS:
            yield matrix[s:e], labels[s:e]
    if not frames and len(matrix):
        yield matrix, labels
    if mixed:
        for left, right in zip(frames, frames[1:]):
            s, _, first = left
            _, e, second = right
            if first in BLOCKS or second in BLOCKS:
                continue
            if (first == "task" or second == "task") and (first != second or row["style"] == "none"):
                yield matrix[s:e], labels[s:e]


class Head(nn.Module):
    def __init__(self):
        super().__init__()
        self.projection = nn.Sequential(nn.LayerNorm(768), nn.Linear(768, 48), nn.GELU(), nn.Dropout(.12))
        self.sequence = nn.GRU(50, 36, bidirectional=True, batch_first=True)
        self.classifier = nn.Linear(72, len(ROLES))

    def forward(self, values, positions, lengths):
        joined = torch.cat((self.projection(values), positions), dim=-1)
        packed = nn.utils.rnn.pack_padded_sequence(joined, lengths, batch_first=True, enforce_sorted=False)
        encoded, _ = self.sequence(packed)
        hidden, _ = nn.utils.rnn.pad_packed_sequence(encoded, batch_first=True, total_length=values.shape[1])
        return self.classifier(hidden)


def batch(items):
    lengths = [len(matrix) for matrix, _ in items]
    width = max(lengths)
    values = torch.zeros(len(items), width, 768)
    positions = torch.zeros(len(items), width, 2)
    labels = torch.full((len(items), width), -100, dtype=torch.long)
    for i, (matrix, tags) in enumerate(items):
        n = len(matrix)
        distance = torch.arange(n)
        values[i, :n] = torch.from_numpy(matrix)
        positions[i, :n] = torch.stack((distance, n - 1 - distance), -1).clamp(max=24) / 24
        labels[i, :n] = torch.from_numpy(tags)
    return values, positions, lengths, labels


@torch.inference_mode()
def evaluate(model, dev):
    model.eval()
    loss, samples = 0., 0
    for i in range(0, len(dev), 32):
        x, pos, lengths, y = batch(dev[i:i + 32])
        loss += float(F.cross_entropy(model(x, pos, lengths).transpose(1, 2), y, reduction="sum"))
        samples += sum(lengths)
    return loss / samples


def fit(train, dev, epochs, steps, output, mixed):
    rng = random.Random(SEED)
    torch.manual_seed(SEED)
    model = Head()
    optimizer = torch.optim.AdamW(model.parameters(), lr=.0015, weight_decay=.025)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, epochs, eta_min=.0002)
    best = float("inf")
    logs = []
    for epoch in range(1, epochs + 1):
        rng.shuffle(train)
        model.train()
        for i in range(0, steps * 24, 24):
            x, pos, lengths, y = batch(train[i:i + 24])
            loss = F.cross_entropy(model(x, pos, lengths).transpose(1, 2), y)
            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            optimizer.step()
        scheduler.step()
        value = evaluate(model, dev)
        logs.append({"epoch": epoch, "developmentLoss": value})
        state = {"model": model.state_dict(), "optimizer": optimizer.state_dict(), "scheduler": scheduler.state_dict(),
                 "epoch": epoch, "rng": {"python": rng.getstate(), "torch": torch.get_rng_state()}, "mixed": mixed}
        if value < best:
            best = value
            torch.save(state, output / "best.pt")
        print("mixed" if mixed else "single", epoch, value, flush=True)
    torch.save(state, output / "last.pt")
    state = torch.load(output / "best.pt", weights_only=True)
    model.load_state_dict(state["model"])
    model.eval()
    return model, {"bestEpoch": state["epoch"], "logs": logs, "windows": len(train)}


@torch.inference_mode()
def run(model, rows, features, routes):
    output = []
    count = Counter()
    for row, matrix, source in zip(rows, features, routes, strict=True):
        indexes, labels, _ = annotations(row, matrix)
        estimates = []
        for i, frame in enumerate(source["outputs"]["Local-Edit"]["frames"]):
            if frame["role"] != "task":
                continue
            span = frame["span"]
            start, stop = (indexes[span[key]] for key in ("s", "e"))
            if start >= stop:
                continue
            y = labels[start:stop]
            values, positions, lengths, _ = batch([(matrix[start:stop], y)])
            logits = model(values, positions, lengths)[0].softmax(-1).numpy()
            predictions = logits.argmax(axis=1)
            blocked = y >= 2
            mixed = bool(blocked.any() and (y == 1).any())
            count.update({"taskWindows": 1, "characters": len(y), "correct": int((predictions == y).sum()),
                          "negativeCharacters": int(blocked.sum()), "negativeDetected": int(((predictions >= 2) & blocked).sum()),
                          "positiveCharacters": int((y == 1).sum()), "positiveLost": int(((y == 1) & (predictions != 1)).sum()),
                          "mixedWindows": int(mixed), "mixedBoth": int(mixed and (predictions[blocked] >= 2).any() and
                              (predictions[y == 1] == 1).any())})
            estimates.append({"index": i, "start": start, "stop": stop, "probabilities": logits.round(6).tolist()})
        output.append({"id": row["id"], "tasks": estimates})
    return dict(count), output


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("encoder", type=Path)
    cli.add_argument("recipe", type=Path)
    cli.add_argument("corpus", type=Path)
    cli.add_argument("tokens", type=Path)
    cli.add_argument("routes", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--suite", action="append", nargs=3, required=True, metavar=("NAME", "RAW", "TOKENS"))
    cli.add_argument("--epochs", type=int, default=7)
    cli.add_argument("--steps", type=int, default=48)
    args = cli.parse_args()
    if min(args.epochs, args.steps) < 1 or len({name for name, _, _ in args.suite}) != len(args.suite):
        raise ValueError("Expected positive training budget and unique suites")
    recipe = json.loads(args.recipe.read_bytes())
    if recipe["r9"] != R9_SHA or recipe["graph"] != fingerprints(args.encoder):
        raise ValueError("Encoder lineage differs")
    with gzip.open(args.routes, "rt") as file:
        routes = json.load(file)
    if routes["lineage"]["encoder"] != recipe["graph"]:
        raise ValueError("Route encoder differs")
    rows, tokens = bundle(args.corpus, args.tokens)
    taken = {canon(row["text"]) for row in rows if row["split"] in {"dev", "train"}}
    torch.set_num_threads(2)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    encoder = ort.InferenceSession(str(args.encoder), options, providers=["CPUExecutionProvider"])
    sets = {}
    for split in ("train", "dev"):
        ids = [i for i, row in enumerate(rows) if row["split"] == split]
        matrices, uncovered = encode(encoder, [tokens[i] for i in ids])
        if uncovered:
            raise ValueError("Uncovered training character")
        sets[split] = [(rows[i], matrix) for i, matrix in zip(ids, matrices, strict=True)]
    suites = {}
    for name, raw, tok in args.suite:
        frozen, pieces = bundle(Path(raw), Path(tok))
        if any(canon(row["text"]) in taken for row in frozen) or [(x["id"], x["text"]) for x in frozen] != [
                (x["id"], x["row"]["text"]) for x in routes["sets"][name]]:
            raise ValueError("Scope replay suite differs or overlaps training")
        matrices, uncovered = encode(encoder, pieces)
        if uncovered:
            raise ValueError("Uncovered evaluation character")
        suites[name] = (frozen, matrices, routes["sets"][name])
    args.output.mkdir(exist_ok=False, parents=True)
    metadata = {"encoder": recipe["graph"], "r9": R9_SHA, "roles": ROLES, "seed": SEED, "epochs": args.epochs,
                "steps": args.steps,
                "torch": str(torch.__version__), "data": fingerprints(args.corpus), "tokens": fingerprints(args.tokens),
                "routes": fingerprints(args.routes), "models": {},
                "suites": {name: [fingerprints(Path(raw)), fingerprints(Path(tok))] for name, raw, tok in args.suite}}
    dev = [window for row, matrix in sets["dev"] for window in windows(row, matrix, True)]
    for mode in ("single", "mixed"):
        output = args.output / mode
        output.mkdir()
        train = [window for row, matrix in sets["train"] for window in windows(row, matrix, mode == "mixed")]
        if len(train) < args.steps * 24:
            raise ValueError("Training budget exceeds available windows")
        model, metrics = fit(train, dev, args.epochs, args.steps, output, mode == "mixed")
        replay = {}
        scores = {}
        for name, (suite_rows, features, upstream) in suites.items():
            scores[name], replay[name] = run(model, suite_rows, features, upstream)
        metrics["replay"] = scores
        metrics["checkpoint"] = fingerprints(output / "best.pt")
        metadata["models"][mode] = metrics
        with gzip.open(output / "probabilities.gz", "wt") as file:
            json.dump(replay, file, ensure_ascii=False)
        print(mode, scores, flush=True)
    (args.output / "recipe.json").write_text(json.dumps(metadata, indent=2) + "\n")


if __name__ == "__main__":
    main()
