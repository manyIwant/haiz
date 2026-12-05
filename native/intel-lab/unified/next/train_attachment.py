"""Learn requirement-to-task attachment on frozen R9 features with a competing root option."""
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
from sequence_crf import fingerprints, utf16_offsets, canon
from train_segments import SEED


def examples(row, matrix, frames=None):
    """Use the same candidate representation for gold boundaries and live proposals."""
    gold = frames is None
    frames = row["frames"] if gold else frames
    boundaries = {offset: i for i, offset in enumerate(utf16_offsets(row["text"]))}
    tasks = []
    for index, frame in enumerate(frames):
        span = frame if gold else frame["span"]
        start, end = (boundaries[span[key]] for key in ("s", "e"))
        if not (start < end) or frame["role"] not in {"task", "requirement"}:
            continue
        child = matrix[start:end].mean(axis=0)
        if tasks:
            owners = [None, *(owner for owner, _, _ in tasks)]
            parent = frame.get("parent") if gold and frame["role"] == "requirement" else None
            if not gold or parent in owners:
                support = np.stack([np.zeros_like(child), *(vec for _, _, vec in tasks)])
                context = np.asarray([[1, 0, 0, min(end - start, 48) / 48],
                    *[[0, min(max(start - stop, 0), 64) / 64, min(len(tasks) - i - 1, 4) / 4,
                       min(end - start, 48) / 48] for i, (_, stop, _) in enumerate(tasks)]], dtype=np.float32)
                yield index, owners, child, support, context, owners.index(parent)
        if frame["role"] == "task":
            tasks.append((index, end, child))


def match(span, targets):
    def overlap(other):
        common = min(span["e"], other["e"]) - max(span["s"], other["s"])
        return max(0, common) / (max(span["e"], other["e"]) - min(span["s"], other["s"]))

    hits = [target for target in targets if overlap(target) >= .55]
    return hits[0] if len(hits) == 1 else None


def on_predicted_spans(row, matrix, plans):
    eligible = [frame for frame in row["frames"] if frame["role"] in {"task", "requirement"}]
    seen = set()
    for frames in plans:
        for item in examples(row, matrix, frames):
            index, owners, *features, _ = item
            child = frames[index]["span"]
            target = match(child, eligible)
            if target is None:
                continue
            if target["role"] == "requirement":
                expected = row["frames"][target["parent"]]
                parent = match(expected, [frames[i]["span"] for i in owners[1:]])
                if parent is None:
                    continue
                label = next(j for j, i in enumerate(owners[1:], 1) if frames[i]["span"] is parent)
            else:
                label = 0
            identity = (child["s"], child["e"], tuple((frames[i]["span"]["s"], frames[i]["span"]["e"]) for i in owners[1:]))
            if identity not in seen:
                seen.add(identity)
                yield (index, owners, *features, label)


class ParentHead(nn.Module):
    def __init__(self, contextual):
        super().__init__()
        self.contextual = contextual
        if contextual:
            self.project = nn.Sequential(nn.LayerNorm(768), nn.Linear(768, 36), nn.GELU())
        self.score = nn.Sequential(nn.Linear(36 * 4 + 4 if contextual else 4, 40),
                                   nn.GELU(), nn.Dropout(.1), nn.Linear(40, 1))

    def forward(self, child, parents, geometry):
        if self.contextual:
            parent = self.project(parents)
            local = self.project(child).unsqueeze(1).expand_as(parent)
            geometry = torch.cat((local, parent, local * parent, (local - parent).abs(), geometry), dim=-1)
        return self.score(geometry).squeeze(-1)


def collate(entries):
    width = max(len(row[1]) for row in entries)
    length = len(entries)
    children = torch.from_numpy(np.stack([row[2] for row in entries]))
    parents, geometry = torch.zeros(length, width, 768), torch.zeros(length, width, 4)
    mask = torch.zeros(length, width, dtype=torch.bool)
    for i, (_, owners, _, support, context, _) in enumerate(entries):
        n = len(owners)
        parents[i, :n] = torch.from_numpy(support)
        geometry[i, :n] = torch.from_numpy(context)
        mask[i, :n] = True
    labels = torch.tensor([entry[-1] for entry in entries])
    return children, parents, geometry, mask, labels


def scores(model, entries):
    child, parents, geometry, mask, labels = collate(entries)
    return model(child, parents, geometry).masked_fill(~mask, -1e4), labels


@torch.inference_mode()
def predict(model, entries):
    model.eval()
    results = []
    for start in range(0, len(entries), 48):
        batch = entries[start:start + 48]
        logits, _ = scores(model, batch)
        for item, row in zip(batch, logits.tolist(), strict=True):
            results.append(row[:len(item[1])])
    return results


def metrics(entries, logits, threshold):
    outcomes = Counter()
    for (_, _, _, _, _, expected), row in zip(entries, logits, strict=True):
        owner = 1 + int(np.argmax(row[1:]))
        selected = owner if row[owner] - row[0] >= threshold else 0
        outcomes.update({"count": 1, "targets": int(expected != 0), "correct": int(selected == expected),
                         "attached": int(selected != 0), "trueOwner": int(selected == expected != 0),
                         "wrongAttachment": int(selected != 0 and selected != expected)})
    return dict(outcomes)


def run(train, dev, output, contextual, epochs):
    torch.manual_seed(SEED)
    rng = random.Random(SEED)
    model = ParentHead(contextual)
    optimizer = torch.optim.AdamW(model.parameters(), lr=.002, weight_decay=.03)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, epochs, eta_min=.0002)
    best_loss = float("inf")
    logs = []
    for epoch in range(1, epochs + 1):
        model.train()
        rng.shuffle(train)
        for offset in range(0, len(train), 32):
            logits, labels = scores(model, train[offset:offset + 32])
            loss = F.cross_entropy(logits, labels)
            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            optimizer.step()
        scheduler.step()
        dev_logits = predict(model, dev)
        dev_loss = float(np.mean([np.logaddexp.reduce(row) - row[entry[-1]]
                                  for entry, row in zip(dev, dev_logits, strict=True)]))
        logs.append({"epoch": epoch, "loss": dev_loss})
        state = {"model": model.state_dict(), "optimizer": optimizer.state_dict(), "scheduler": scheduler.state_dict(),
                 "epoch": epoch, "rng": {"python": rng.getstate(), "torch": torch.get_rng_state()},
                 "contextual": contextual}
        if dev_loss < best_loss:
            best_loss = dev_loss
            torch.save(state, output / "best.pt")
    torch.save(state, output / "last.pt")
    checkpoint = torch.load(output / "best.pt", weights_only=True)
    model.load_state_dict(checkpoint["model"])
    dev_logits = predict(model, dev)
    offsets = sorted({max(row[1:]) - row[0] for row in dev_logits} | {0.})
    operating_points = [{"threshold": t, **metrics(dev, dev_logits, t)} for t in offsets]
    safe = [point for point in operating_points if point["wrongAttachment"] == 0 and point["trueOwner"]]
    selected = max(safe, key=lambda point: point["trueOwner"])["threshold"] if safe else None
    return model, {"logs": logs, "epoch": checkpoint["epoch"], "development": metrics(dev, dev_logits, 0),
                   "operatingPoints": operating_points, "safeThreshold": selected}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("encoder", type=Path)
    parser.add_argument("encoder_recipe", type=Path)
    parser.add_argument("corpus", type=Path)
    parser.add_argument("tokens", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--suite", action="append", default=[], nargs=3, metavar=("NAME", "JSONL", "TOKENS"))
    parser.add_argument("--candidates", type=Path)
    parser.add_argument("--history", nargs=3, metavar=("JSONL", "TOKENS", "ROUTES"))
    parser.add_argument("--epochs", type=int, default=12)
    args = parser.parse_args()
    if args.epochs < 1 or len({name for name, _, _ in args.suite}) != len(args.suite):
        raise ValueError("Expected positive epochs and unique suites")
    graph = json.loads(args.encoder_recipe.read_text())
    if graph["r9"] != R9_SHA or graph["graph"] != fingerprints(args.encoder):
        raise ValueError("Expected the verified R9 encoder")
    rows, tokens = bundle(args.corpus, args.tokens)
    used = {canon(row["text"]) for row in rows if row["split"] in {"train", "dev"}}
    suites = {name: bundle(Path(raw), Path(tokens)) for name, raw, tokens in args.suite}
    if any(canon(row["text"]) in used for suite, _ in suites.values() for row in suite):
        raise ValueError("Attachment holdout overlaps development")
    if args.candidates:
        with gzip.open(args.candidates, "rt", encoding="utf-8") as file:
            proposals = json.load(file)
        if proposals["encoder"] != graph["graph"] or proposals["r9"] != graph["r9"]:
            raise ValueError("Candidate encoder lineage differs")
    else:
        proposals = None
    history = None
    if args.history:
        raw, token_path, route_path = map(Path, args.history)
        prior_rows, prior_tokens = bundle(raw, token_path)
        with gzip.open(route_path, "rt", encoding="utf-8") as file:
            source = json.load(file)
        if source["data"] != fingerprints(raw) or source["encoder"] != graph["graph"]:
            raise ValueError("History lineage differs")
        if [(r["id"], r["text"]) for r in source["rows"]] != [(r["id"], r["text"]) for r in prior_rows]:
            raise ValueError("History proposal alignment differs")
        historical_fit = {canon(row["text"]) for row in prior_rows if row["split"] == "fit"}
        historical_dev = {canon(row["text"]) for row in prior_rows if row["split"] == "dev"}
        if historical_fit & historical_dev or any(canon(row["text"]) in historical_fit | historical_dev
                                                   for suite, _ in suites.values() for row in suite):
            raise ValueError("Proposal partitions overlap")
        history = (prior_rows, prior_tokens, source["rows"])
    args.output.mkdir(parents=True, exist_ok=False)
    torch.set_num_threads(2)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    encoder = ort.InferenceSession(str(args.encoder), options, providers=["CPUExecutionProvider"])
    data = {}
    for partition in ("train", "dev"):
        ids = [i for i, row in enumerate(rows) if row["split"] == partition and
               (history is None or canon(row["text"]) not in historical_dev)]
        matrices, uncovered = encode(encoder, [tokens[i] for i in ids])
        if uncovered:
            raise ValueError("Uncovered character in attachment training")
        data[partition] = [entry for i, matrix in zip(ids, matrices, strict=True) for entry in examples(rows[i], matrix)]
    historical_counts = None
    if history is not None:
        prior_rows, prior_tokens, predicted = history
        matrices, uncovered = encode(encoder, prior_tokens)
        if uncovered:
            raise ValueError("Uncovered character in proposal training")
        observed = {"fit": [], "dev": []}
        for row, matrix, options_ in zip(prior_rows, matrices, predicted, strict=True):
            observed[row["split"]].extend(on_predicted_spans(row, matrix, options_["frames"]))
        historical_counts = {split: {"rows": len(entries), "targets": sum(entry[-1] != 0 for entry in entries)}
                             for split, entries in observed.items()}
        if not all(0 < counts["targets"] < counts["rows"] for counts in historical_counts.values()):
            raise ValueError(f"Insufficient identified proposals in historical splits: {historical_counts}")
        data["train"].extend(observed["fit"])
        data["dev"] = observed["dev"]
    prepared = {}
    for name, (suite, token_rows) in suites.items():
        matrices, uncovered = encode(encoder, token_rows)
        if uncovered:
            raise ValueError("Uncovered character in attachment evaluation")
        plans = proposals["eval"].get(name, {}).get("rows") if proposals else None
        if plans is not None and [(r["id"], r["text"]) for r in plans] != [(r["id"], r["text"]) for r in suite]:
            raise ValueError("Candidate notification lineage differs")
        prepared[name] = [(row, list(examples(row, matrix)),
                           [list(examples(row, matrix, plan["frames"])) for plan in plans[i]["plans"]] if plans else [])
                          for i, (row, matrix) in enumerate(zip(suite, matrices, strict=True))]
    metadata = {"encoder": graph["graph"], "r9": graph["r9"], "seed": SEED, "torch": str(torch.__version__),
                "epochs": args.epochs, "corpus": fingerprints(args.corpus), "tokens": fingerprints(args.tokens),
                "candidates": fingerprints(args.candidates) if args.candidates else None,
                "history": [fingerprints(Path(path)) for path in args.history] if args.history else None,
                "historicalCounts": historical_counts,
                "suites": {name: [fingerprints(Path(raw)), fingerprints(Path(tokens))] for name, raw, tokens in args.suite},
                "partitions": {split: {"rows": len(entries), "targets": sum(entry[-1] != 0 for entry in entries)}
                               for split, entries in data.items()}, "models": {}}
    for contextual in (False, True):
        key = "contextual" if contextual else "geometry"
        folder = args.output / key
        folder.mkdir()
        model, report = run(data["train"].copy(), data["dev"], folder, contextual, args.epochs)
        report["tests"] = {}
        results = {}
        for name, records in prepared.items():
            entries = [entry for _, gold, _ in records for entry in gold]
            predicted = predict(model, entries)
            result = iter(predicted)
            report["tests"][name] = {"argmax": metrics(entries, predicted, 0),
                "safe": metrics(entries, predicted, report["safeThreshold"]) if report["safeThreshold"] is not None else None}
            results[name] = [{"id": row["id"], "gold": [{"index": entry[0], "options": entry[1], "label": entry[-1],
                               "logits": next(result)} for entry in gold],
                               "proposals": [[{"index": entry[0], "options": entry[1], "logits": logits}
                                   for entry, logits in zip(plan, predict(model, plan), strict=True)] for plan in plans]}
                              for row, gold, plans in records]
        metadata["models"][key] = report
        with gzip.open(folder / "predictions.json.gz", "wt", encoding="utf-8") as writer:
            json.dump(results, writer, ensure_ascii=False)
        print(key, report["development"], report["safeThreshold"], report["tests"], flush=True)
    (args.output / "recipe.json").write_text(json.dumps(metadata, indent=2) + "\n")


if __name__ == "__main__":
    main()
