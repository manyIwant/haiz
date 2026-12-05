"""Fit a semi-Markov decoder over frozen R9 features with auxiliary semantic fields."""
import argparse
from copy import deepcopy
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

from contextual_polarity import HIDDEN, R9_SHA, VOCAB_SHA, bundle, encode
from sequence_crf import canon, fingerprints, gold_tags, utf16_offsets

ROLES = ("outside", "task", "requirement", "shared_object", "completed_exemption", "conditional_exemption",
         "negation", "defer", "uncertain", "cancel", "reschedule")
TYPES = ("action", "object", "condition", "time", "negative", "exemption", "audience", "requirement", "target")
TAGS = ("O", *(f"{prefix}:{name}" for name in TYPES for prefix in ("B", "I")))
SEED = 817
LIMIT = 96
N_BEST = 4


class SegmentHead(nn.Module):
    def __init__(self):
        super().__init__()
        self.encode = nn.Sequential(nn.LayerNorm(768), nn.Linear(768, 72), nn.GELU(), nn.Dropout(.12))
        self.start = nn.Linear(72, 30)
        self.end = nn.Linear(72, 30)
        self.mean = nn.Linear(72, 30, bias=False)
        self.length = nn.Embedding(LIMIT, 30)
        self.segment = nn.Linear(30, len(ROLES))
        self.field = nn.Linear(72, len(TAGS))

    def forward(self, features):
        encoded = self.encode(features)
        length = encoded.shape[1]
        ends = torch.arange(length, device=features.device)
        widths = torch.arange(LIMIT, device=features.device)[:length]
        begins = ends[:, None] - widths[None, :]
        indices = begins.clamp(min=0)
        sums = F.pad(self.mean(encoded).cumsum(1), (0, 0, 1, 0))
        pooled = (sums[:, ends + 1, None, :] - sums[:, indices, :]) / (widths[None, None, :, None] + 1)
        spans = (self.start(encoded)[:, indices, :] + self.end(encoded)[:, :, None, :] +
                 pooled + self.length(widths)[None, None, :, :]).tanh()
        logits = self.segment(spans)
        invalid = (begins < 0)[None, :, :, None] | ((widths > 0)[None, None, :, None] &
                                                  (torch.arange(len(ROLES), device=features.device) == 0)[None, None, None, :])
        return logits.masked_fill(invalid, -1e4), self.field(encoded)


def targets(row, matrix):
    offsets = utf16_offsets(row["text"])
    index = {point: i for i, point in enumerate(offsets)}
    partition = []
    last = 0
    for frame in row["frames"]:
        start, ending = index[frame["s"]], index[frame["e"]]
        if start < last or ending <= start or ending - start > LIMIT:
            raise ValueError(f"Unrepresentable gold span: {row['id']}")
        partition.extend((i, 0, 0) for i in range(last, start))
        partition.append((ending - 1, ending - start - 1, ROLES.index(frame["role"])))
        last = ending
    partition.extend((i, 0, 0) for i in range(last, len(matrix)))
    _, field, _ = gold_tags(row)
    return row, matrix, partition, [TAGS.index(tag) for tag in field]


def batch_examples(examples):
    n = max(len(item[1]) for item in examples)
    inputs = torch.zeros(len(examples), n, 768)
    fields = torch.full((len(examples), n), -100, dtype=torch.long)
    lengths = []
    paths = []
    for i, (_, matrix, segments, tags) in enumerate(examples):
        lengths.append(len(matrix))
        inputs[i, :len(matrix)] = torch.from_numpy(matrix)
        fields[i, :len(matrix)] = torch.tensor(tags)
        paths.extend((i, *segment) for segment in segments)
    return inputs, fields, torch.tensor(lengths), torch.tensor(paths).T


def loss_terms(scores, fields, expected, lengths, path):
    marginal = scores.logsumexp(-1)
    dp = [torch.zeros(len(scores), device=scores.device)]
    for end in range(scores.shape[1]):
        valid_width = min(end + 1, scores.shape[2])
        previous = torch.stack(dp[-valid_width:][::-1], dim=1)
        dp.append((previous + marginal[:, end, :valid_width]).logsumexp(1))
    normalizer = torch.stack(dp, 1).gather(1, lengths[:, None]).sum()
    energy = scores[tuple(path)].sum()
    seg = (normalizer - energy) / lengths.sum()
    token = F.cross_entropy(fields.transpose(1, 2), expected, ignore_index=-100)
    return seg, token


def best_paths(scores, k):
    n, limit, classes = scores.shape
    values = np.full((n + 1, k), -np.inf)
    values[0, 0] = 0
    links = {}
    for end in range(1, n + 1):
        width = min(end, limit)
        previous = values[end - np.arange(1, width + 1)]
        current = previous[:, :, None] + scores[end - 1, :width, None, :]
        flat = current.ravel()
        top = np.argpartition(-flat, k - 1)[:k]
        top = sorted(top, key=lambda i: (-flat[i], i))
        values[end] = flat[top]
        for choice, selected in enumerate(top):
            w, parent, role = np.unravel_index(selected, current.shape)
            links[end, choice] = int(end - w - 1), int(parent), int(role)
    result = []
    for k_index, score in enumerate(values[n]):
        if not np.isfinite(score):
            continue
        end, path = n, []
        while end:
            start, k_index, role = links[end, k_index]
            if role:
                path.append((start, end, role))
            end = start
        result.append((float(score), list(reversed(path))))
    return result


def evidence(text, offsets, logits):
    result = []
    i = 0
    while i < len(logits):
        current = int(logits[i].argmax())
        if not current:
            i += 1
            continue
        tag = TAGS[current][2:]
        start = i
        confidence = float(logits[i, current])
        i += 1
        while i < len(logits):
            following = int(logits[i].argmax())
            if TAGS[following] != "I:" + tag:
                break
            confidence = min(confidence, float(logits[i, following]))
            i += 1
        result.append({"s": offsets[start], "e": offsets[i], "text": text[start:i], "type": tag, "confidence": confidence})
    return result


def structure(row, fields, path):
    frames = []
    offsets = utf16_offsets(row["text"])
    owner = None
    for start, end, role in path:
        kind = ROLES[role]
        s, e = offsets[start], offsets[end]
        local = [f for f in fields if s <= f["s"] < f["e"] <= e]
        frame = {"span": {"s": s, "e": e, "text": row["text"][start:end]}, "role": kind, "fields": local, "parent": None}
        if kind in ("requirement", "shared_object") and owner is not None:
            frame["parent"] = owner
            if kind == "shared_object" and "action" in frames[owner]:
                frame["action"] = frames[owner]["action"]
        if kind == "task":
            owner = len(frames)
            action = next((f for f in local if f["type"] == "action"), None)
            if action:
                frame["action"] = {"evidence": action, "owner": owner}
        if kind in ("cancel", "reschedule"):
            frame["change"] = {"state": "blocked", "candidates": [], "reason": "尚无历史证据核对"}
        frames.append(frame)
    return {"frames": frames, "starts": [f["span"]["s"] for f in frames[1:]], "rawFields": fields}


@torch.inference_mode()
def evaluate_loss(model, items):
    model.eval()
    total = np.zeros(2)
    for start in range(0, len(items), 12):
        batch = items[start:start + 12]
        x, y, sizes, path = batch_examples(batch)
        scores, fields = model(x)
        total += np.asarray([float(term) for term in loss_terms(scores, fields, y, sizes, path)]) * len(batch)
    return total / len(items)


@torch.inference_mode()
def predict(model, rows, encodings):
    model.eval()
    answers = []
    for start in range(0, len(rows), 12):
        batch = list(zip(rows[start:start + 12], encodings[start:start + 12], strict=True))
        max_length = max(len(matrix) for _, matrix in batch)
        x = torch.zeros(len(batch), max_length, 768)
        for i, (_, matrix) in enumerate(batch):
            x[i, :len(matrix)] = torch.from_numpy(matrix)
        scores, fields = model(x)
        for i, (row, matrix) in enumerate(batch):
            size = len(matrix)
            field_probs = fields[i, :size].softmax(-1).numpy()
            projected = evidence(row["text"], utf16_offsets(row["text"]), field_probs)
            plans = [{"score": score, **structure(row, projected, path)}
                     for score, path in best_paths(scores[i, :size].numpy(), N_BEST)]
            answers.append({"id": row["id"], "text": row["text"], "plans": plans})
    return answers


def training(model, items, dev, output, recipe):
    optimizer = torch.optim.AdamW(model.parameters(), lr=.002, weight_decay=.04)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=recipe["epochs"], eta_min=.0002)
    rng = random.Random(SEED)
    by_length = sorted(items, key=lambda item: len(item[1]))
    best = float("inf")
    logs = []
    best_epoch = None
    for current in range(1, recipe["epochs"] + 1):
        model.train()
        chunks = [by_length[i:i + 60] for i in range(0, len(items), 60)]
        batches = []
        for chunk in chunks:
            rng.shuffle(chunk)
            batches.extend(chunk[i:i + 12] for i in range(0, len(chunk), 12))
        rng.shuffle(batches)
        if recipe["steps"]:
            batches = batches[:recipe["steps"]]
        total = np.zeros(2)
        for batch in batches:
            x, y, sizes, path = batch_examples(batch)
            optimizer.zero_grad(set_to_none=True)
            scores, fields = model(x)
            seg, token = loss_terms(scores, fields, y, sizes, path)
            (seg + .35 * token).backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 3.)
            optimizer.step()
            total += np.asarray([float(seg.detach()), float(token.detach())])
        sched.step()
        valid = evaluate_loss(model, dev)
        error = float(valid[0] + .35 * valid[1])
        record = {"epoch": current, "trainingLoss": (total / len(batches)).tolist(),
                  "devLoss": valid.tolist(), "devObjective": error, "learningRate": sched.get_last_lr()[0]}
        logs.append(record)
        print(json.dumps(record), flush=True)
        payload = {"recipe": recipe, "state": model.state_dict(), "optimizer": optimizer.state_dict(),
                   "scheduler": sched.state_dict(), "rng": torch.get_rng_state(), "pythonRng": rng.getstate(),
                   "epoch": current, "logs": logs}
        torch.save(payload, output / "last.pt")
        if error < best:
            best = error
            best_epoch = current
            checkpoint = deepcopy(payload)
            torch.save(checkpoint, output / "best.pt")
        if current - best_epoch >= 3:
            break
    model.load_state_dict(checkpoint["state"])
    return logs, checkpoint["epoch"]


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("encoder", type=Path)
    cli.add_argument("encoder_recipe", type=Path)
    cli.add_argument("corpus", type=Path)
    cli.add_argument("tokens", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--suite", nargs=3, action="append", required=True, metavar=("NAME", "JSONL", "TOKENS"))
    cli.add_argument("--epochs", type=int, default=10)
    cli.add_argument("--steps", type=int, help="Cap shuffled minibatches to compare training budgets")
    args = cli.parse_args()
    encoder_recipe = json.loads(args.encoder_recipe.read_text())
    if encoder_recipe["r9"] != R9_SHA or encoder_recipe["vocab"] != VOCAB_SHA or encoder_recipe["graph"] != fingerprints(args.encoder):
        raise ValueError("Expected verified Android R9 feature graph")
    if args.steps is not None and args.steps < 1:
        raise ValueError("Training steps must be positive")
    if len({name for name, _, _ in args.suite}) != len(args.suite):
        raise ValueError("Repeated suite")
    source, pieces = bundle(args.corpus, args.tokens)
    train_texts = {canon(row["text"]) for row in source if row["split"] == "train"}
    suites = {name: bundle(Path(data), Path(tokens)) for name, data, tokens in args.suite}
    if any(canon(row["text"]) in train_texts for rows, _ in suites.values() for row in rows):
        raise ValueError("Evaluation intersects training")
    if {row["group"] for row in source if row["split"] == "train"} & {row["group"] for row in source if row["split"] == "dev"}:
        raise ValueError("Training and checkpoint selection share scenario group")
    args.output.mkdir(parents=True, exist_ok=False)
    ort_options = ort.SessionOptions()
    ort_options.intra_op_num_threads = 2
    ort_options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(args.encoder), ort_options, providers=["CPUExecutionProvider"])
    if HIDDEN not in {out.name for out in session.get_outputs()}:
        raise ValueError("Missing shared state output")
    started = time.monotonic()
    known = [(row, p) for row, p in zip(source, pieces, strict=True) if row["split"] in {"train", "dev"}]
    encoded, _ = encode(session, [p for _, p in known])
    print("encoded", len(encoded), round(time.monotonic() - started, 2), flush=True)
    items = [targets(row, matrix) for (row, _), matrix in zip(known, encoded, strict=True)]
    torch.set_num_threads(2)
    torch.manual_seed(SEED)
    model = SegmentHead()
    train = [row for row in items if row[0]["split"] == "train"]
    dev = [row for row in items if row[0]["split"] == "dev"]
    recipe = {"r9": R9_SHA, "encoder": encoder_recipe["graph"], "data": fingerprints(args.corpus),
              "tokens": fingerprints(args.tokens), "seed": SEED, "train": len(train), "dev": len(dev),
              "epochs": args.epochs, "steps": args.steps, "maxSpan": LIMIT, "beam": N_BEST, "roles": ROLES, "fieldTags": TAGS,
              "parameters": sum(p.numel() for p in model.parameters()), "torch": str(torch.__version__),
              "suites": {name: fingerprints(Path(data)) for name, data, _ in args.suite}}
    logs, epoch = training(model, train, dev, args.output, recipe)
    result = {"recipe": recipe, "checkpoint": fingerprints(args.output / "best.pt"), "bestEpoch": epoch, "eval": {}}
    for name, (rows, tokens) in suites.items():
        matrix, _ = encode(session, tokens)
        result["eval"][name] = predict(model, rows, matrix)
        print(name, len(rows), "actual outputs", flush=True)
    with gzip.open(args.output / "predictions.gz", "wt", encoding="utf-8") as out:
        json.dump(result, out, ensure_ascii=False, separators=(",", ":"))
        out.write("\n")
    (args.output / "recipe.json").write_text(json.dumps({**recipe, "bestEpoch": epoch, "logs": logs,
        "seconds": round(time.monotonic() - started, 3)}, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
