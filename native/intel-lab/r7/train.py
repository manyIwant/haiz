"""R7 PyTorch training and portable weight-only INT8 ONNX export."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import platform
import resource
import sys
import time
import unicodedata

import numpy as np
import onnxruntime as ort
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "r6"))
from train import CharCNN, WIDTH, WINDOW, STRIDE, character, quantize_weights, cross_entropy

ROLES = ("task", "shared_object", "requirement", "completed_exemption", "conditional_exemption", "negation",
         "defer", "uncertain", "cancel", "reschedule")
FIELDS = ("action", "object", "time", "requirement", "audience", "negative", "condition", "target")
OUTPUTS = ("boundary_logits", "role_logits", "field_logits", "shared_logits", "relation_query", "relation_key")
REL = 12
FIRST_VOCAB = 12
CONFIG = ("original", "curated", "expanded-boundary", "expanded", "joint", "distilled")


def load(path):
    return [json.loads(line) for line in path.read_text().splitlines() if line]


def hash_file(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def family(c):
    cp = ord(c)
    if 0x3400 <= cp <= 0x9fff or 0x20000 <= cp <= 0x323af or 0xf900 <= cp <= 0xfaff:
        return 2
    if 0x1f000 <= cp <= 0x1faff or 0x2600 <= cp <= 0x27bf:
        return 3
    if c.isascii() and c.isalpha():
        return 4
    category = unicodedata.category(c)[0]
    return {"L": 5, "N": 6 if c.isascii() else 7, "P": 8, "Z": 9, "S": 10}.get(category, 9 if c.isspace() else 11)


def as_windows(row, vocab, buckets, teacher=None):
    text = row["text"]
    indices = {0: 0}
    offset = 0
    for i, ch in enumerate(text, 1):
        offset += 2 if ord(ch) > 0xffff else 1
        indices[offset] = i
    keys = [character(c) for c in text]
    defaults = [family(c) if buckets else 1 for c in keys]
    ids = [vocab.get(c, fallback) for c, fallback in zip(keys, defaults)]
    targets = np.full((6, len(ids)), -100, dtype=np.int64)
    targets[0] = 0
    targets[0, 0] = -100
    frames = row.get("frames")
    units = frames if frames else row["units"]
    starts = [indices[u["s"]] for u in units]
    targets[0, starts[1:]] = 1
    targets[0, starts[0]] = -100
    soft = np.full(len(ids), -1, np.float32)
    if teacher is not None:
        for raw, cp in indices.items():
            if cp < len(ids) and 0 < raw < len(teacher) and teacher[raw] is not None and targets[0, cp] >= 0:
                soft[cp] = teacher[raw]
    if frames:
        targets[2] = 0
        for at, frame in zip(starts, frames):
            targets[1, at] = ROLES.index(frame["role"])
            targets[3, at] = int(frame.get("sharedTime", False))
            if frame.get("parent") is not None:
                targets[4, at] = starts[frame["parent"]]
            if frame["role"] in ("task", "cancel", "reschedule"):
                targets[5, at] = 1
            for field in frame["fields"]:
                s, e = indices[field["s"]], indices[field["e"]]
                base = 2*FIELDS.index(field["type"]) + 1
                targets[2, s] = base
                targets[2, s+1:e] = base + 1
    for start in range(0, len(ids), STRIDE):
        end = min(start + WINDOW, len(ids))
        left = (WINDOW-STRIDE)//2 if start else 0
        right = end-start if end == len(ids) else (WINDOW+STRIDE)//2
        y = np.full((6, WINDOW), -100, np.int64)
        y[:, left:right] = targets[:, start+left:start+right]
        y[5, :end-start] = targets[5, start:end]
        parent = y[4] - start
        y[4] = np.where((parent >= 0) & (parent < end-start), parent, -100)
        z = np.full(WINDOW, -1, np.float32)
        z[left:right] = soft[start+left:start+right]
        pad = (0, WINDOW-end+start)
        yield np.pad(ids[start:end], pad), np.pad(defaults[start:end], pad), y, z
        if end == len(ids):
            break


def dataset(rows, vocab, buckets, teacher):
    values = [window for row in rows for window in as_windows(row, vocab, buckets, teacher.get(row["id"]))]
    return TensorDataset(*(torch.from_numpy(np.stack(values)) for values in zip(*values)))


class Structure(CharCNN):
    def __init__(self, count, joint):
        super().__init__(count, False)
        self.joint_structure = joint
        if joint:
            self.roles = nn.Linear(WIDTH, len(ROLES))
            self.fields = nn.Linear(WIDTH, 1 + 2*len(FIELDS))
            self.shared = nn.Linear(WIDTH, 2)
            self.query = nn.Linear(WIDTH, REL)
            self.key = nn.Linear(WIDTH, REL)

    def forward(self, chars):
        mask = (chars != 0).unsqueeze(1)
        state = self.embed(chars).transpose(1, 2)
        for conv in self.convs:
            state = (state + conv(state).relu()) * mask
        state = state.transpose(1, 2)
        if self.joint_structure:
            return self.boundary(state), self.roles(state), self.fields(state), self.shared(state), self.query(state), self.key(state)
        return (self.boundary(state),)


def loss_fn(values, labels, soft, weights):
    loss = cross_entropy(values[0], labels[:, 0], weights)
    if len(values) > 1:
        boundary, roles, fields, shared, query, key = values
        loss = loss + .70*cross_entropy(roles, labels[:, 1]) + .65*cross_entropy(fields, labels[:, 2])
        loss = loss + .20*cross_entropy(shared, labels[:, 3])
        links = (query @ key.transpose(1, 2)) / np.sqrt(REL)
        candidates = labels[:, 5] == 1
        before = torch.ones((WINDOW, WINDOW), dtype=torch.bool, device=labels.device).tril(-1)
        links = links.masked_fill(~(candidates[:, None] & before[None]), -1000.0)
        loss = loss + .35*cross_entropy(links, labels[:, 4])
        s = soft >= 0
        logits = (boundary[..., 1]-boundary[..., 0])/2.0
        softened = torch.sigmoid(torch.logit(soft.clamp(.001, .999))/2.0)
        divergence = nn.functional.binary_cross_entropy_with_logits(logits, softened, reduction="none")
        loss = loss + .30*(divergence*s).sum()/s.sum().clamp(min=1)
    return loss


def scores(values, y, threshold=.5):
    observed = y[:, 0] >= 0
    log_odds = np.log(threshold/(1-threshold))
    p = (values[0][..., 1]-values[0][..., 0])[observed] >= log_odds
    g = y[:, 0][observed] == 1
    tp, fp, fn = int((g & p).sum()), int((~g & p).sum()), int((g & ~p).sum())
    result = {"tp": tp, "fp": fp, "fn": fn, "boundaryF1": 2*tp/max(1,2*tp+fp+fn)}
    if len(values) > 1:
        for name, idx in (("roleAccuracy", 1), ("fieldAccuracy", 2), ("sharedTimeAccuracy", 3)):
            g = y[:, idx]
            keep = g > 0 if idx == 2 else g >= 0
            result[name] = float((values[idx].argmax(-1)[keep] == g[keep]).mean())
        query, key = values[4:]
        scores = query @ key.transpose(0, 2, 1)
        mask = (y[:, 5] == 1)[:, None, :] & np.tril(np.ones((WINDOW, WINDOW), bool), k=-1)[None]
        keep = y[:, 4] >= 0
        result["parentAccuracy"] = float((np.where(mask, scores, -1000.).argmax(-1)[keep] == y[:, 4][keep]).mean())
    return result


@torch.no_grad()
def predict(model, data, device):
    model.eval()
    batches = [tuple(v.cpu().numpy() for v in model(x.to(device))) for x, *_ in DataLoader(data, batch_size=64)]
    return list(map(np.concatenate, zip(*batches)))


def main():
    p = argparse.ArgumentParser()
    for name in ("legacy", "authored", "curated", "output"):
        p.add_argument(name, type=Path)
    p.add_argument("--mode", choices=CONFIG, required=True)
    p.add_argument("--teacher", type=Path)
    p.add_argument("--device", choices=("cpu", "mps"), default="cpu")
    p.add_argument("--seed", type=int, default=487)
    p.add_argument("--epochs", type=int, default=12)
    p.add_argument("--threads", type=int, default=2)
    args = p.parse_args()
    torch.set_num_threads(args.threads)
    torch.manual_seed(args.seed)
    if args.device == "mps" and not torch.backends.mps.is_available():
        raise SystemExit("MPS unavailable on this computer")
    legacy = [r for r in load(args.legacy) if r["split"] == "train"]
    curated = set(json.loads(args.curated.read_text()))
    authored = load(args.authored)
    student_rows = [r for r in authored if r["split"] == "train"]
    dev = [r for r in authored if r["split"] == "dev"]
    joint = args.mode in ("expanded", "joint", "distilled")
    buckets = args.mode in ("joint", "distilled")
    distill = args.mode == "distilled"
    teacher = {}
    if distill:
        if not args.teacher:
            raise SystemExit("--teacher is required for distillation")
        teacher = json.loads(args.teacher.read_text())
        if teacher["data"] != hash_file(args.authored) or set(teacher["predictions"]) != {r["id"] for r in student_rows}:
            raise ValueError("Teacher data mismatch or non-training predictions present")
    train = legacy if args.mode == "original" else [r for r in legacy if r["id"] in curated]
    use_authored = joint or args.mode == "expanded-boundary"
    vocab_rows = train + (student_rows if use_authored else [])
    chars = Counter(character(c) for row in vocab_rows for c in row["text"])
    vocab = {c: idx for idx, c in enumerate(sorted(c for c, n in chars.items() if n >= 2), FIRST_VOCAB)}
    # Full supervision is rare relative to legacy boundaries. Each authored row appears 3× in the epoch.
    if use_authored:
        train += student_rows * 3
    train_data = dataset(train, vocab, buckets, teacher.get("predictions", {}))
    dev_data = dataset(dev, vocab, buckets, {})
    device = torch.device(args.device)
    batch = 64
    loader = DataLoader(train_data, batch_size=batch, shuffle=True, generator=torch.Generator().manual_seed(args.seed))
    model = Structure(len(vocab)+FIRST_VOCAB, joint).to(device)
    optimum = torch.optim.AdamW(model.parameters(), lr=.0018)
    weights = torch.tensor([1., 6.], device=device)
    labels = dev_data.tensors[2].numpy()
    curves, best, checkpoint = [], -1, None
    started = time.perf_counter()
    for epoch in range(1, args.epochs+1):
        model.train()
        total = 0.
        for x, replacement, y, soft in loader:
            x, replacement, y, soft = x.to(device), replacement.to(device), y.to(device), soft.to(device)
            noisy = torch.rand(x.shape, device=device) < .08
            x = torch.where(noisy & (x >= FIRST_VOCAB), replacement, x)
            optimum.zero_grad()
            loss = loss_fn(model(x), y, soft, weights)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 5.)
            optimum.step()
            total += float(loss.detach())
        obs = scores(predict(model, dev_data, device), labels)
        value = obs["boundaryF1"] + (.30*obs["roleAccuracy"] + .15*obs["fieldAccuracy"] + .10*obs["parentAccuracy"] if joint else 0)
        if value > best:
            best = value
            checkpoint = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            best_epoch = epoch
        record = {"epoch": epoch, "loss": total/len(loader), "dev": obs, "elapsedSeconds": time.perf_counter()-started}
        curves.append(record)
        print(json.dumps(record), flush=True)
    seconds = time.perf_counter()-started
    model.cpu().load_state_dict(checkpoint)
    model.eval()
    args.output.mkdir(parents=True, exist_ok=True)
    prefix = args.output / args.mode
    fp32, int8 = prefix.with_suffix(".fp32.onnx"), prefix.with_suffix(".onnx")
    outputs = OUTPUTS if joint else OUTPUTS[:1]
    torch.onnx.export(model, (torch.zeros((1, WINDOW), dtype=torch.int64),), str(fp32),
        input_names=["characters"], output_names=list(outputs), opset_version=17,
        dynamic_axes={name: {0: "batch"} for name in ("characters", *outputs)}, dynamo=False)
    quantized = quantize_weights(fp32, int8)
    settings = ort.SessionOptions()
    settings.intra_op_num_threads = 1
    settings.inter_op_num_threads = 1
    x = dev_data.tensors[0].numpy()
    reference = predict(model, dev_data, "cpu")
    fp = ort.InferenceSession(fp32, sess_options=settings, providers=["CPUExecutionProvider"]).run(None, {"characters": x})
    session = ort.InferenceSession(int8, sess_options=settings, providers=["CPUExecutionProvider"])
    q = session.run(None, {"characters": x})
    max_error = max(float(np.max(np.abs(a-b))) for a,b in zip(reference, fp))
    if max_error > .001 or not all(np.isfinite(a).all() for a in q):
        raise ValueError("ONNX export mismatch")
    threshold = max((.4,.5,.6,.7,.8,.9), key=lambda t: scores(q, labels, t)["boundaryF1"])
    meta = {"name": f"haiz-r7-v1-{args.mode}", "bytes": int8.stat().st_size, "sha256": hash_file(int8), "window": WINDOW,
        "stride": STRIDE, "vocabulary": vocab, "buckets": buckets, "roles": ROLES, "fields": FIELDS, "relationWidth": REL,
        "threshold": threshold, "outputs": outputs}
    prefix.with_suffix(".json").write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":"))+"\n")
    torch.save({"state_dict": checkpoint, "meta": meta}, prefix.with_suffix(".pt"))
    timing = []
    for row in x:
        begin = time.perf_counter()
        session.run(None, {"characters": row[None, :]})
        timing.append((time.perf_counter()-begin)*1000)
    report = {"mode": args.mode, "config": {"seed": args.seed, "epochs": args.epochs, "bestEpoch": best_epoch,
        "width": WIDTH, "batch": batch, "learningRate": .0018, "threads": args.threads, "dropoutToUnknown": .08},
        "sha256": {"legacy": hash_file(args.legacy), "authored": hash_file(args.authored), "curated": hash_file(args.curated),
                   "teacherPredictions": hash_file(args.teacher) if distill else None, "teacher": teacher.get("teacher"), "model": meta["sha256"]},
        "environment": {"host": platform.platform(), "device": args.device, "torch": str(torch.__version__), "ort": ort.__version__},
        "trainingSeconds": seconds, "peakRssMiB": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/(2**20 if platform.system()=="Darwin" else 1024),
        "parameters": sum(w.numel() for w in model.parameters()), "trainRowsSeenPerEpoch": len(train), "int8Bytes": meta["bytes"],
        "fp32Bytes": fp32.stat().st_size, "quantizedTensors": quantized, "torchFp32MaxLogitDelta": max_error,
        "int8MaxDelta": {n: float(np.max(np.abs(a-b))) for n, a, b in zip(outputs, fp, q)},
        "boundaryDecisionAgreement": float(np.mean((fp[0].argmax(-1)==q[0].argmax(-1))[labels[:,0]>=0])),
        "devInt8": scores(q, labels, threshold), "devFp32": scores(fp, labels, threshold),
        "oneWindowOrtMs": {"p50": float(np.median(timing)), "p95": float(np.percentile(timing, 95))}, "curves": curves}
    (args.output / (args.mode+"-train.json")).write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n")


if __name__ == "__main__":
    main()
