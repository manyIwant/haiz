"""Round 5 · Semantic Boundary: one encoder, three heads (runs in CI: torch, transformers, the Hugging Face hub).

  role      the clause role (8), from the pair "previous clause [SEP] clause" ([CLS] vector)
  kind      the item kind (6), same input
  boundary  for every token of a whole message (single sequence, max 128 tokens): does a new unit start at
            this token? Trained on ml/data/boundary.jsonl (messages written with and without punctuation,
            spaces, line breaks, slashes, emoji, English mixed in), hard labels only.

  teacher   hfl/rbt3 (Apache-2.0), fine-tuned on the labelled clauses
  students  hfl/minirbt-h256 (Apache-2.0), cut to L layers, its vocabulary pruned to the characters and
            word pieces HAIZ can meet, positions cut to 128; trained twice:
              hard  labelled clauses only
              kd    labelled clauses + the teacher's soft labels on them and on unlabelled pairs
Each model is exported to ONNX, INT8-quantized and measured; its predictions on every clause the bench asks
about go to predictions.json (role, p, probs, kind, kp) for the node bench (group G).

Usage: python ml/train_student.py <out dir> [--teacher hfl/rbt3] [--student hfl/minirbt-h256] [--layers 2,3]
       [--teacher-epochs 4] [--student-epochs 10] [--student-lr 2e-4] [--tiny]   (--tiny: random weights, for a dry run)
"""
import argparse, hashlib, json, os, resource, time
import numpy as np, torch
from torch import nn
from torch.nn import functional as F

ROLES = ["item", "attach", "none", "reschedule", "cancel", "retract", "amend", "exempt"]
KINDS = ["homework", "exam", "deadline", "bring", "event", "notice"]
MAXLEN = 64
MAXB = 128
ap = argparse.ArgumentParser()
ap.add_argument("out"); ap.add_argument("--teacher", default="hfl/rbt3"); ap.add_argument("--student", default="hfl/minirbt-h256")
ap.add_argument("--layers", default="2,3"); ap.add_argument("--teacher-epochs", type=int, default=4); ap.add_argument("--teacher-lr", type=float, default=5e-5)
ap.add_argument("--student-epochs", type=int, default=10); ap.add_argument("--student-lr", type=float, default=2e-4)
ap.add_argument("--beta", type=float, default=1.0); ap.add_argument("--modes", default="hard,kd"); ap.add_argument("--alpha", type=float, default=0.5); ap.add_argument("--temp", type=float, default=2.0); ap.add_argument("--tiny", action="store_true")
A = ap.parse_args()
os.makedirs(A.out, exist_ok=True)
torch.manual_seed(0); np.random.seed(0); torch.set_num_threads(max(1, os.cpu_count() or 1))
from transformers import BertConfig, BertModel, BertTokenizerFast

rows = [json.loads(l) for l in open("ml/data/clauses.jsonl")]
unl = [json.loads(l) for l in open("ml/data/unlabeled.jsonl")]
pred_rows = [json.loads(l) for l in open("ml/data/predict.jsonl")] if os.path.exists("ml/data/predict.jsonl") else []
tr = [r for r in rows if r["split"] == "train"]
VAL = {k: [r for r in rows if r["split"] == k] for k in ("val", "val-hand", "val-hand4", "val-gen", "val-b5")}
brows = [json.loads(l) for l in open("ml/data/boundary.jsonl")]
btr = [r for r in brows if r["split"] == "train"]
BVAL = {k: [r for r in brows if r["split"] == k] for k in ("val-b", "val-bhand")}
y_role = lambda rs: torch.tensor([ROLES.index(r["role"]) for r in rs])
y_kind = lambda rs: torch.tensor([KINDS.index(r["kind"]) if r.get("kind") else -100 for r in rs])
cnt = np.bincount([ROLES.index(r["role"]) for r in tr], minlength=len(ROLES))
CW = torch.tensor((len(tr) / (len(ROLES) * np.maximum(cnt, 1))) ** 0.5, dtype=torch.float32)


class Clf(nn.Module):
    def __init__(self, enc):
        super().__init__()
        self.enc, H = enc, enc.config.hidden_size
        self.drop = nn.Dropout(0.1); self.role = nn.Linear(H, len(ROLES)); self.kind = nn.Linear(H, len(KINDS)); self.bound = nn.Linear(H, 2)

    def forward(self, input_ids, attention_mask, token_type_ids):
        hs = self.drop(self.enc(input_ids=input_ids, attention_mask=attention_mask, token_type_ids=token_type_ids).last_hidden_state)
        h = hs[:, 0]
        return self.role(h), self.kind(h), self.bound(hs)


def load_bert(repo, tiny_cfg=None):
    if A.tiny:
        cfg = BertConfig(vocab_size=21128, **tiny_cfg)
        return BertModel(cfg, add_pooling_layer=False), BertTokenizerFast("/tmp/haiz-tiny-vocab.txt", do_lower_case=True)
    return BertModel.from_pretrained(repo, add_pooling_layer=False), BertTokenizerFast.from_pretrained(repo)


def enc(tok, rs):
    e = tok([r["prev"] or "无" for r in rs], [r["text"] for r in rs], truncation=True, max_length=MAXLEN, padding=True, return_tensors="pt")
    return e["input_ids"], e["attention_mask"], e["token_type_ids"]


def benc(tok, rs):
    """whole messages → ids, mask, types, and per-token labels (1: a unit starts here, 0: not, -100: special/pad)"""
    e = tok([r["text"] for r in rs], truncation=True, max_length=MAXB, padding=True, return_tensors="pt", return_offsets_mapping=True)
    off = e["offset_mapping"]; lab = torch.full(e["input_ids"].shape, -100, dtype=torch.long)
    for i, r in enumerate(rs):
        st = set(r["startsCp"])
        for j in range(off.shape[1]):
            a, b = int(off[i, j, 0]), int(off[i, j, 1])
            if b > a and e["attention_mask"][i, j]: lab[i, j] = 1 if a in st else 0
    return e["input_ids"], e["attention_mask"], e["token_type_ids"], lab


def bprobs(model, tok, rs, bs=64):
    """P(boundary) for every labelled token, with the labels and the message index"""
    model.eval(); P, L, M = [], [], []
    with torch.no_grad():
        for i in range(0, len(rs), bs):
            ii, am, tt, lab = benc(tok, rs[i:i + bs])
            p = F.softmax(model(ii, am, tt)[2], -1)[..., 1]
            m = lab >= 0
            P.append(p[m]); L.append(lab[m]); M.append((torch.arange(len(rs[i:i + bs]))[:, None].expand_as(lab) + i)[m])
    return torch.cat(P), torch.cat(L), torch.cat(M)


def bmetrics(P, L, M, rs, t=0.5):
    pr = P >= t; tp = int((pr & (L == 1)).sum()); fp = int((pr & (L == 0)).sum()); fn = int((~pr & (L == 1)).sum())
    exact = torch.ones(len(rs), dtype=torch.bool); exact.scatter_reduce_(0, M, (pr == (L == 1)), reduce="amin")
    styles, multi = {}, [0, 0]
    for i, r in enumerate(rs):
        s = styles.setdefault(r["style"], [0, 0]); s[0] += int(exact[i]); s[1] += 1
        if r["starts"]: multi[0] += int(exact[i]); multi[1] += 1
    P_ = tp / max(1, tp + fp); R_ = tp / max(1, tp + fn)
    return {"n": len(rs), "t": t, "P": round(100 * P_, 1), "R": round(100 * R_, 1), "F1": round(100 * 2 * P_ * R_ / max(1e-9, P_ + R_), 1), "exact": round(100 * float(exact.float().mean()), 1), "exactMulti": f"{multi[0]}/{multi[1]}",
            "byStyle": {k: f"{a}/{b}" for k, (a, b) in sorted(styles.items())}}


def logits(model, tok, rs, bs=128):
    model.eval(); R, K = [], []
    with torch.no_grad():
        for i in range(0, len(rs), bs):
            r, k, _ = model(*enc(tok, rs[i:i + bs])); R.append(r); K.append(k)
    return (torch.cat(R), torch.cat(K)) if R else (torch.zeros(0, len(ROLES)), torch.zeros(0, len(KINDS)))


def metrics(R, K, rs):
    p, g = R.argmax(1).numpy(), y_role(rs).numpy()
    f1 = []
    for c in range(len(ROLES)):
        if not (g == c).any(): continue
        tp = ((p == c) & (g == c)).sum(); f1.append(2 * tp / max(1, 2 * tp + ((p == c) & (g != c)).sum() + ((p != c) & (g == c)).sum()))
    gk = y_kind(rs).numpy(); m = gk >= 0
    return {"n": len(rs), "roleAcc": round(100 * float((p == g).mean()), 1), "macroF1": round(100 * float(np.mean(f1)), 1),
            "kindN": int(m.sum()), "kindAcc": round(100 * float((K.argmax(1).numpy()[m] == gk[m]).mean()), 1) if m.any() else None}


def train(model, tok, epochs, lr, teacher=None):
    """teacher = (role logits, kind logits) on tr, and (role, kind) on unl: adds the distillation terms"""
    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=0.01)
    spe = (len(tr) + 31) // 32; steps = epochs * spe
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: min(1.0, (s + 1) / (0.06 * steps)) * max(0.0, 1 - s / steps))
    yr, yk, T, a = y_role(tr), y_kind(tr), A.temp, A.alpha
    t0 = time.time(); upos = 0; uperm = torch.randperm(len(unl)); bpos = 0; bperm = torch.randperm(len(btr))
    BW = torch.tensor([1.0, 3.0])

    def kd(sr, sk, tr_, tk_):
        lr_ = F.kl_div(F.log_softmax(sr / T, -1), F.softmax(tr_ / T, -1), reduction="batchmean") * T * T
        m = tr_.argmax(1) == 0  # the teacher reads it as an item: its kind distribution is worth copying
        lk = F.kl_div(F.log_softmax(sk[m] / T, -1), F.softmax(tk_[m] / T, -1), reduction="batchmean") * T * T if m.any() else sr.sum() * 0
        return lr_ + 0.5 * lk

    for ep in range(epochs):
        model.train(); perm = torch.randperm(len(tr)); tot = 0.0
        for i in range(0, len(tr), 32):
            b = perm[i:i + 32]; rs = [tr[j] for j in b]
            sr, sk, _ = model(*enc(tok, rs))
            hard = F.cross_entropy(sr, yr[b], weight=CW) + 0.5 * F.cross_entropy(sk, yk[b], ignore_index=-100) if (yk[b] >= 0).any() else F.cross_entropy(sr, yr[b], weight=CW)
            loss = hard
            if teacher is not None:
                (TR, TK), (UR, UK) = teacher
                loss = (1 - a) * hard + a * kd(sr, sk, TR[b], TK[b])
                ub = uperm[upos:upos + 32]; upos += 32
                if upos >= len(unl): upos = 0; uperm = torch.randperm(len(unl))
                ur, uk, _ = model(*enc(tok, [unl[j] for j in ub]))
                loss = loss + a * kd(ur, uk, UR[ub], UK[ub])
            bb = bperm[bpos:bpos + 24]; bpos += 24
            if bpos >= len(btr): bpos = 0; bperm = torch.randperm(len(btr))
            bi, bm, bt, bl = benc(tok, [btr[j] for j in bb])
            bo = model(bi, bm, bt)[2]
            loss = loss + A.beta * F.cross_entropy(bo.reshape(-1, 2), bl.reshape(-1), weight=BW, ignore_index=-100)
            loss.backward(); torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0); opt.step(); sched.step(); opt.zero_grad(); tot += loss.item()
        R, K = logits(model, tok, VAL["val"])
        bv = BVAL["val-bhand"]
        print(f"[train] epoch {ep + 1}/{epochs} loss {tot / spe:.3f} val {metrics(R, K, VAL['val'])} boundary(val-bhand) {bmetrics(*bprobs(model, tok, bv), bv)} {time.time() - t0:.0f}s", flush=True)
    return round(time.time() - t0)


def prune_student(repo, layers, extra_texts):
    """minirbt-h256 cut to `layers` layers (evenly spaced, keeping the first and last), positions to 128,
    vocabulary to: special tokens, every single-character token, ##letters/digits, and every token the
    corpus uses. Returns the new model, its tokenizer, and what was kept."""
    base, tok = load_bert(repo, dict(hidden_size=256, num_hidden_layers=6, num_attention_heads=4, intermediate_size=1024))
    vocab = tok.get_vocab(); inv = {i: t for t, i in vocab.items()}
    keep = set(tok.all_special_ids)
    keep |= {i for t, i in vocab.items() if len(t) == 1 or (t.startswith("##") and len(t) == 3 and t[2].isascii() and t[2].isalnum())}
    for i in range(0, len(extra_texts), 512):
        ch = extra_texts[i:i + 512]
        for ids in tok([p or "无" for p, _ in ch], [t for _, t in ch], truncation=True, max_length=MAXLEN)["input_ids"]: keep.update(ids)
    keep = sorted(keep)
    vfile = os.path.join(A.out, f"vocab-pruned-{len(keep)}.txt")
    with open(vfile, "w", encoding="utf-8") as f: f.write("\n".join(inv[i] for i in keep) + "\n")
    ntok = BertTokenizerFast(vfile, do_lower_case=True, tokenize_chinese_chars=True, strip_accents=None)
    pick = sorted(set(int(round(x)) for x in np.linspace(0, base.config.num_hidden_layers - 1, layers)))
    cfg = BertConfig(**{**base.config.to_dict(), "vocab_size": len(keep), "num_hidden_layers": len(pick), "max_position_embeddings": 128})
    stu = BertModel(cfg, add_pooling_layer=False)
    sd, nsd = base.state_dict(), {}
    kidx = torch.tensor(keep)
    for k, v in stu.state_dict().items():
        if k == "embeddings.word_embeddings.weight": nsd[k] = sd[k][kidx]
        elif k == "embeddings.position_embeddings.weight": nsd[k] = sd[k][:128]
        elif k == "embeddings.position_ids": nsd[k] = v
        elif k.startswith("encoder.layer."):
            j = int(k.split(".")[2]); nsd[k] = sd[k.replace(f"encoder.layer.{j}.", f"encoder.layer.{pick[j]}.", 1)]
        else: nsd[k] = sd[k]
    stu.load_state_dict(nsd)
    # the pruned tokenizer must read every corpus text exactly as the full one did
    sample = extra_texts[::7][:3000]
    a = tok([p or "无" for p, _ in sample], [t for _, t in sample], truncation=True, max_length=MAXLEN)["input_ids"]
    b = ntok([p or "无" for p, _ in sample], [t for _, t in sample], truncation=True, max_length=MAXLEN)["input_ids"]
    remap = {o: n for n, o in enumerate(keep)}
    bad = sum(1 for x, y in zip(a, b) if [remap.get(i, -1) for i in x] != y)
    return stu, ntok, {"layersKept": pick, "vocab": len(keep), "vocabFull": len(vocab), "tokenizerMismatches": bad, "checked": len(sample), "vocabFile": vfile}


def export(model, tok, name, extra):
    d = os.path.join(A.out, name); os.makedirs(d, exist_ok=True)
    model.eval()
    ii, am, tt = enc(tok, tr[:2])
    fp32, int8 = os.path.join(d, "model.fp32.onnx"), os.path.join(d, "model.onnx")
    torch.onnx.export(model, (ii, am, tt), fp32, input_names=["input_ids", "attention_mask", "token_type_ids"], output_names=["role_logits", "kind_logits", "boundary_logits"],
                      dynamic_axes={"input_ids": {0: "b", 1: "t"}, "attention_mask": {0: "b", 1: "t"}, "token_type_ids": {0: "b", 1: "t"}, "role_logits": {0: "b"}, "kind_logits": {0: "b"}, "boundary_logits": {0: "b", 1: "t"}}, opset_version=17)
    from onnxruntime.quantization import quantize_dynamic, QuantType
    quantize_dynamic(fp32, int8, weight_type=QuantType.QInt8)
    tok.save_vocabulary(d)
    import onnxruntime as ort
    so = ort.SessionOptions(); so.intra_op_num_threads = 1; so.inter_op_num_threads = 1
    sess = ort.InferenceSession(int8, so)
    feed = lambda rs: dict(zip(["input_ids", "attention_mask", "token_type_ids"], [x.numpy().astype(np.int64) for x in enc(tok, rs)]))
    def ort_logits(rs):
        R, K = [], []
        for i in range(0, len(rs), 64):
            r, k, _ = sess.run(None, feed(rs[i:i + 64])); R.append(r); K.append(k)
        return torch.tensor(np.concatenate(R)), torch.tensor(np.concatenate(K))
    lat1, lat3 = [], []
    v = VAL["val"]
    for i in range(min(60, len(v))):
        f = feed([v[i]]); t = time.perf_counter(); sess.run(None, f); lat1.append((time.perf_counter() - t) * 1000)
        f = feed(v[i:i + 3]); t = time.perf_counter(); sess.run(None, f); lat3.append((time.perf_counter() - t) * 1000)
    ev = {k: metrics(*ort_logits(rs), rs) for k, rs in VAL.items()}
    # boundary, through the INT8 file: P(boundary) per labelled token, scored at several thresholds; the split
    # threshold is the one with the best F1 on the two validation sets together (never on a test set)
    def ort_bprobs(rs):
        P, L, M = [], [], []
        for i in range(0, len(rs), 64):
            ii, am, tt, lab = benc(tok, rs[i:i + 64])
            b = sess.run(None, {"input_ids": ii.numpy().astype(np.int64), "attention_mask": am.numpy().astype(np.int64), "token_type_ids": tt.numpy().astype(np.int64)})[2]
            p = torch.tensor(b).softmax(-1)[..., 1]; m = lab >= 0
            P.append(p[m]); L.append(lab[m]); M.append((torch.arange(len(rs[i:i + 64]))[:, None].expand_as(lab) + i)[m])
        return torch.cat(P), torch.cat(L), torch.cat(M)
    bp = {k: ort_bprobs(rs) for k, rs in BVAL.items()}
    grid = [round(float(x), 2) for x in np.arange(0.2, 0.95, 0.05)]
    f1 = {t: float(np.mean([bmetrics(*bp[k], BVAL[k], t)["F1"] for k in BVAL])) for t in grid}
    tsplit = max(grid, key=lambda t: f1[t])
    bev = {k: {"at0.5": bmetrics(*bp[k], BVAL[k], 0.5), "atSplit": bmetrics(*bp[k], BVAL[k], tsplit)} for k in BVAL}
    blat = []
    for r in BVAL["val-bhand"][:60]:
        ii, am, tt, _ = benc(tok, [r]); f = {"input_ids": ii.numpy().astype(np.int64), "attention_mask": am.numpy().astype(np.int64), "token_type_ids": tt.numpy().astype(np.int64)}
        t = time.perf_counter(); sess.run(None, f); blat.append((time.perf_counter() - t) * 1000)
    if pred_rows:
        R, K = ort_logits(pred_rows); PR, PK = F.softmax(R, -1).numpy(), F.softmax(K, -1).numpy()
        json.dump({f'{r["prev"]}\u0001{r["text"]}': [ROLES[int(q.argmax())], round(float(q.max()), 4), [round(float(x), 4) for x in q], KINDS[int(k.argmax())], round(float(k.max()), 4)]
                   for r, q, k in zip(pred_rows, PR, PK)}, open(os.path.join(d, "predictions.json"), "w"), ensure_ascii=False)
    sha = hashlib.sha256(open(int8, "rb").read()).hexdigest()
    meta = {"name": name, "roles": ROLES, "kinds": KINDS, "maxLen": MAXLEN, "boundaryMaxLen": MAXB, "inputs": ["input_ids", "attention_mask", "token_type_ids"], "outputs": ["role_logits", "kind_logits", "boundary_logits"],
            "pair": "previous clause (or 无) [SEP] clause", "boundary": "whole message as one sequence; boundary_logits[..., 1] = a unit starts at this token", "lowercase": True, "bytes": os.path.getsize(int8), "sha256": sha,
            "tBoundary": tsplit}
    json.dump(meta, open(os.path.join(d, "clause-model.json"), "w"), ensure_ascii=False, indent=1)
    os.remove(fp32)
    rep = {**extra, "name": name, "params": sum(p.numel() for p in model.parameters()), "int8Bytes": os.path.getsize(int8), "sha256": sha,
           "latencyMs1": {"p50": round(float(np.median(lat1)), 2), "p95": round(float(np.percentile(lat1, 95)), 2)},
           "latencyMs3": {"p50": round(float(np.median(lat3)), 2), "p95": round(float(np.percentile(lat3, 95)), 2)}, "threads": 1, "eval": ev, "boundary": bev, "boundaryF1ByT": {str(t): round(v, 1) for t, v in f1.items()}, "tBoundary": tsplit,
           "boundaryLatencyMs1": {"p50": round(float(np.median(blat)), 2), "p95": round(float(np.percentile(blat, 95)), 2)},
           "peakRssMB": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)}
    json.dump(rep, open(os.path.join(d, "report.json"), "w"), ensure_ascii=False, indent=1)
    print("HAIZ_STUDENT " + json.dumps(rep, ensure_ascii=False), flush=True)
    return rep


if A.tiny:  # a dry run needs a vocabulary: every character in the data
    chars = sorted({ch for r in rows + unl + pred_rows + [dict(text=b["text"], prev="") for b in brows] for ch in (r["text"] + r["prev"]).lower()})
    with open("/tmp/haiz-tiny-vocab.txt", "w") as f: f.write("\n".join((["[PAD]", "[UNK]", "[CLS]", "[SEP]", "[MASK]", "无"] + [c for c in chars if c.strip() and c != "无"] + [f"[unused{i}]" for i in range(21128)])[:21128]))
reports = []
# 1. teacher
tenc, ttok = load_bert(A.teacher, dict(hidden_size=64, num_hidden_layers=2, num_attention_heads=2, intermediate_size=128))
teacher = Clf(tenc)
secs = train(teacher, ttok, A.teacher_epochs, A.teacher_lr)
reports.append(export(teacher, ttok, "teacher-rbt3", {"repo": A.teacher, "role": "teacher", "trainSeconds": secs, "license": "Apache-2.0"}))
T_tr, T_unl = logits(teacher, ttok, tr), logits(teacher, ttok, unl)
del teacher
# 2. students
texts = [(r["prev"], r["text"]) for r in rows + unl] + [("", r["text"]) for r in btr]  # not the bench pairs: blind set 3 must not shape the vocabulary
for L in [int(x) for x in A.layers.split(",")]:
    for mode in A.modes.split(","):
        torch.manual_seed(0)
        senc, stok, info = prune_student(A.student, L, texts)
        print(f"[student] L{L} {mode} {info}", flush=True)
        stu = Clf(senc)
        secs = train(stu, stok, A.student_epochs, A.student_lr, (T_tr, T_unl) if mode == "kd" else None)
        reports.append(export(stu, stok, f"student-L{L}-{mode}", {"repo": A.student, "role": "student", "mode": mode, "layers": L, "trainSeconds": secs, "license": "Apache-2.0", **{k: v for k, v in info.items() if k != "vocabFile"}}))
json.dump(reports, open(os.path.join(A.out, "reports.json"), "w"), ensure_ascii=False, indent=1)
print("HAIZ_STUDENTS_DONE", len(reports), flush=True)
