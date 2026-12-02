"""Train a whole-message character CNN, then export float and weight-only INT8 ONNX."""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import platform
import resource
import time
import unicodedata

import numpy as np
import onnx
from onnx import helper, numpy_helper
import onnxruntime as ort
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset


WINDOW = 128
STRIDE = 64
WIDTH = 48
ROLES = ["item", "attach", "none", "reschedule", "cancel", "retract", "amend", "exempt"]
KINDS = ["homework", "exam", "deadline", "bring", "event", "notice"]
OUTPUTS = ["boundary_logits", "role_logits", "kind_logits"]


def character(c):
    if c.isspace():
        return " " if c != "\n" else c
    normalized = unicodedata.normalize("NFKC", c).lower()
    if len(normalized) != 1:
        return c
    return "0" if normalized in "0123456789" else normalized


def windows(row, vocabulary):
    """Assign each character in an overlap to the window with the most context."""
    text = row["text"]
    ids = [vocabulary.get(character(c), 1) for c in text]
    positions = {}
    offset = 0
    for i, c in enumerate(text):
        positions[offset] = i
        offset += 2 if ord(c) > 0xFFFF else 1
    starts = {positions[u["s"]]: (index, u) for index, u in enumerate(row["units"])}
    for start in range(0, len(ids), STRIDE):
        end = min(start + WINDOW, len(ids))
        left = start + (WINDOW - STRIDE) // 2 if start else start
        right = start + (WINDOW + STRIDE) // 2 if end < len(ids) else end
        target = np.full((3, WINDOW), -100, dtype=np.int64)
        target[0, left - start:right - start] = 0
        if start == 0:
            target[0, 0] = -100
        for i in range(left, right):
            if i not in starts:
                continue
            index, unit = starts[i]
            if index > 0:
                target[0, i-start] = 1
            else:
                target[0, i-start] = -100
            target[1, i-start] = ROLES.index(unit["role"])
            if "kind" in unit:
                target[2, i-start] = KINDS.index(unit["kind"])
        encoded = np.pad(np.array(ids[start:end], dtype=np.int64), (0, WINDOW-end+start))
        yield encoded, target
        if end == len(ids):
            break


def batch_data(rows, vocabulary):
    encoded, targets = zip(*(x for row in rows for x in windows(row, vocabulary)))
    return TensorDataset(torch.tensor(np.stack(encoded)), torch.tensor(np.stack(targets)))


class CharCNN(nn.Module):
    def __init__(self, vocab_size, joint):
        super().__init__()
        self.joint = joint
        self.embed = nn.Embedding(vocab_size, WIDTH, padding_idx=0)
        self.convs = nn.ModuleList(nn.Conv1d(WIDTH, WIDTH, 5, dilation=d, padding=2*d) for d in (1, 2, 4, 8))
        self.boundary = nn.Linear(WIDTH, 2)
        self.role = nn.Linear(WIDTH, len(ROLES)) if joint else None
        self.kind = nn.Linear(WIDTH, len(KINDS)) if joint else None

    def forward(self, chars):
        mask = (chars != 0).unsqueeze(1)
        z = self.embed(chars).transpose(1, 2)
        for conv in self.convs:
            z = (z + conv(z).relu()) * mask
        z = z.transpose(1, 2)
        if self.joint:
            return self.boundary(z), self.role(z), self.kind(z)
        return (self.boundary(z),)


def cross_entropy(output, target, weights=None):
    value = nn.functional.cross_entropy(output.flatten(0, 1), target.flatten(), ignore_index=-100, weight=weights, reduction="sum")
    return value / (target != -100).sum().clamp(min=1)


def metrics(logits, labels, threshold=0.5, temperature=1.0):
    keep = labels[:, 0] >= 0
    delta = (logits[0][..., 1] - logits[0][..., 0])[keep] / temperature
    p = np.exp(-np.logaddexp(0, -delta))
    gold = labels[:, 0][keep] == 1
    pred = p >= threshold
    tp = int(np.sum(pred & gold))
    fp = int(np.sum(pred & ~gold))
    fn = int(np.sum(~pred & gold))
    result = {"tp": tp, "fp": fp, "fn": fn, "precision": tp/max(1,tp+fp), "recall": tp/max(1,tp+fn), "f1": 2*tp/max(1,2*tp+fp+fn)}
    result["brier"] = float(np.mean((p-gold)**2))
    result["nll"] = float(np.mean(np.logaddexp(0, delta) - delta*gold))
    bins = np.minimum((p * 10).astype(int), 9)
    result["ece"] = float(sum(np.abs(p[bins == i].sum()-gold[bins == i].sum()) for i in range(10))/len(p))
    for i, label in enumerate(("role", "kind"), start=1):
        if i < len(logits):
            valid = labels[:, i] >= 0
            result[label + "N"] = int(valid.sum())
            result[label + "Accuracy"] = float((logits[i].argmax(-1)[valid] == labels[:, i][valid]).mean())
    return result


@torch.no_grad()
def predict(model, data, device):
    batches = [tuple(a.cpu().numpy() for a in model(x.to(device))) for x, _ in DataLoader(data, batch_size=96)]
    return list(map(np.concatenate, zip(*batches)))


def train(model, datasets, args, device):
    generator = torch.Generator().manual_seed(args.seed)
    loader = DataLoader(datasets["train"], batch_size=64, shuffle=True, generator=generator)
    weights = torch.tensor([1., 6.], device=device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.002)
    curves, best, checkpoint = [], -1, None
    for epoch in range(1, args.epochs+1):
        start = time.perf_counter()
        model.train()
        total = 0.0
        for x, y in loader:
            x, y = x.to(device), y.to(device)
            optimizer.zero_grad()
            values = model(x)
            loss = cross_entropy(values[0], y[:, 0], weights)
            if model.joint:
                loss = loss + 0.4 * cross_entropy(values[1], y[:, 1]) + 0.25 * cross_entropy(values[2], y[:, 2])
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 5.0)
            optimizer.step()
            total += float(loss.detach())
        model.eval()
        dev = datasets["dev"]
        result = metrics(predict(model, dev, device), dev.tensors[1].numpy())
        if result["f1"] > best:
            best = result["f1"]
            checkpoint = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
        log = {"epoch": epoch, "trainLoss": total/len(loader), "dev": result, "seconds": time.perf_counter()-start}
        curves.append(log)
        print(json.dumps(log), flush=True)
    model.load_state_dict(checkpoint)
    return curves


def quantize_weights(source, target):
    """INT8 constants and FP32 activations, using portable DequantizeLinear."""
    model = onnx.load(source)
    weights, dequantizers = [], []
    for w in list(model.graph.initializer):
        a = numpy_helper.to_array(w)
        if a.ndim < 2 or a.dtype != np.float32:
            weights.append(w)
            continue
        scale = np.float32(np.abs(a).max() / 127 or 1)
        names = [w.name + suffix for suffix in (".int8", ".scale", ".zero")]
        values = [np.clip(np.rint(a / scale), -127, 127).astype(np.int8), scale, np.int8(0)]
        weights.extend(numpy_helper.from_array(np.asarray(v), n) for v, n in zip(values, names))
        dequantizers.append(helper.make_node("DequantizeLinear", names, [w.name], name=w.name + ".dequant"))
    del model.graph.initializer[:]
    model.graph.initializer.extend(weights)
    nodes = list(model.graph.node)
    del model.graph.node[:]
    model.graph.node.extend([*dequantizers, *nodes])
    onnx.checker.check_model(model)
    onnx.save(model, target)
    return len(dequantizers)


def publish(model, datasets, vocabulary, args, curves, device, elapsed):
    args.output.mkdir(parents=True, exist_ok=True)
    path = args.output / (args.mode + ".onnx")
    fp32 = args.output / (args.mode + ".fp32.onnx")
    names = OUTPUTS if model.joint else OUTPUTS[:1]
    model.cpu().eval()
    torch.onnx.export(model, (torch.zeros((1, WINDOW), dtype=torch.int64),), fp32,
                      input_names=["characters"], output_names=names,
                      dynamic_axes={name: {0: "batch"} for name in ["characters", *names]},
                      opset_version=17, dynamo=False)
    quantized = quantize_weights(fp32, path)
    so = ort.SessionOptions()
    so.intra_op_num_threads = 1
    so.inter_op_num_threads = 1
    val = datasets["validation"]
    x, y = (v.numpy() for v in val.tensors)
    session = ort.InferenceSession(path, sess_options=so, providers=["CPUExecutionProvider"])
    raw = session.run(names, {"characters": x})
    reference = predict(model, val, "cpu")
    fp = ort.InferenceSession(fp32, sess_options=so, providers=["CPUExecutionProvider"]).run(names, {"characters": x})
    fp_error = max(float(np.max(np.abs(a - b))) for a, b in zip(reference, fp))
    if fp_error > 0.001 or not all(np.isfinite(a).all() for a in raw):
        raise ValueError(f"Export parity failed: torch/FP32 max delta {fp_error}")
    temperature = min((1., 1.15, 1.35, 1.6, 2., 2.5, 3.), key=lambda t: metrics(raw, y, temperature=t)["nll"])
    threshold = max((0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85), key=lambda t: (metrics(raw, y, t, temperature)["f1"], t))
    manifest = {
        "name": "haiz-char-r6-v1-" + args.mode,
        "window": WINDOW, "stride": STRIDE, "vocabulary": vocabulary, "roles": ROLES, "kinds": KINDS,
        "temperature": temperature, "threshold": threshold, "merge": 0.1, "bytes": path.stat().st_size,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest()
    }
    (args.output / (args.mode + ".json")).write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+"\n")
    torch.save({"state_dict": model.state_dict(), "meta": manifest, "joint": model.joint}, args.output / (args.mode + ".pt"))
    counters = np.array([time_run(session, names, s) for s in x[:40]])
    report = {
        "dataSha256": hashlib.sha256(args.data.read_bytes()).hexdigest(),
        "mode": args.mode, "seed": args.seed, "config": {"width": WIDTH, "batch": 64, "lr": 0.002, "epochs": args.epochs},
        "trainingSeconds": elapsed, "trainingDevice": str(device), "platform": platform.platform(),
        "torch": str(torch.__version__), "onnxRuntime": ort.__version__, "threads": args.threads,
        "peakRssMiB": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (2**20 if platform.system() == "Darwin" else 2**10),
        "parameters": sum(w.numel() for w in model.parameters()), "weightTensorsInt8": quantized,
        "int8Bytes": path.stat().st_size, "fp32Bytes": fp32.stat().st_size, "sha256": manifest["sha256"],
        "temperature": temperature, "threshold": threshold, "validationFp32": metrics(fp, y, threshold, temperature),
        "validationInt8": metrics(raw, y, threshold, temperature), "validationUncalibrated": metrics(raw, y, threshold),
        "torchToOnnxMaxLogitError": fp_error, "fp32ToInt8MaxLogitError": {n: float(np.max(np.abs(a-b))) for n, a, b in zip(names, fp, raw)},
        "fp32ToInt8BoundaryDecisionAgreement": float(np.mean(
            ((fp[0][..., 1]-fp[0][..., 0])[y[:, 0]>=0] >= temperature * math.log(threshold/(1-threshold)))
            == ((raw[0][..., 1]-raw[0][..., 0])[y[:, 0]>=0] >= temperature * math.log(threshold/(1-threshold))))),
        "cpuOrtOneWindowMs": {"p50": float(np.median(counters)), "p95": float(np.percentile(counters, 95))},
        "epochs": curves,
    }
    (args.output / (args.mode + "-training.json")).write_text(json.dumps(report, indent=2)+"\n")
    print(json.dumps({k: v for k, v in report.items() if k != "epochs"}), flush=True)


def time_run(session, names, row):
    start = time.perf_counter()
    session.run(names, {"characters": row[None, :]})
    return 1000*(time.perf_counter()-start)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("data", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--device", choices=("cpu", "mps"), default="cpu")
    parser.add_argument("--mode", choices=("joint", "boundary"), default="joint")
    parser.add_argument("--seed", type=int, default=2711)
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--threads", type=int, default=2)
    args = parser.parse_args()
    torch.set_num_threads(args.threads)
    torch.manual_seed(args.seed)
    device = torch.device(args.device)
    if args.device == "mps" and not torch.backends.mps.is_available():
        raise SystemExit("This machine does not expose MPS; use --device cpu.")
    rows = [json.loads(line) for line in args.data.read_text().splitlines()]
    counts = Counter(character(c) for r in rows if r["split"] == "train" for c in r["text"])
    vocabulary = {c: i + 2 for i, c in enumerate(sorted(c for c, n in counts.items() if n >= 2))}
    datasets = {sp: batch_data([r for r in rows if r["split"] == sp], vocabulary) for sp in ("train", "dev", "validation")}
    model = CharCNN(len(vocabulary)+2, args.mode == "joint").to(device)
    start = time.perf_counter()
    curves = train(model, datasets, args, device)
    publish(model, datasets, vocabulary, args, curves, device, time.perf_counter()-start)


if __name__ == "__main__":
    main()
