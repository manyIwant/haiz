"""Round 3 · fine-tune a small Chinese encoder as the clause-role model (runs in CI: needs torch,
transformers and the Hugging Face hub). Input: "previous clause [SEP] clause"; output: one of 8 roles.
Exports ONNX, quantizes it to INT8 (onnxruntime dynamic quantization), and measures size, latency and
memory on CPU. It also writes the model's role for every clause listed in ml/data/predict.jsonl, which the
node bench replays inside Core (group G). Blind set 3 clauses appear in predict.jsonl only on the final run.
Usage: python ml/train_encoder.py <hf repo> <out dir> [epochs] [lr]"""
import json, os, sys, time, resource
import numpy as np, torch
from transformers import AutoTokenizer, AutoModelForSequenceClassification
ROLES = ["item", "attach", "none", "reschedule", "cancel", "retract", "amend", "exempt"]
repo, out = sys.argv[1], sys.argv[2]
epochs = int(sys.argv[3]) if len(sys.argv) > 3 else 4
lr = float(sys.argv[4]) if len(sys.argv) > 4 else 5e-5
os.makedirs(out, exist_ok=True)
torch.manual_seed(0); np.random.seed(0)
rows = [json.loads(l) for l in open("ml/data/clauses.jsonl")]
tr = [r for r in rows if r["split"] == "train"]; vg = [r for r in rows if r["split"] == "val-gen"]; va = [r for r in rows if r["split"] == "val"]
try:
    tok = AutoTokenizer.from_pretrained(repo)
    model = AutoModelForSequenceClassification.from_pretrained(repo, num_labels=len(ROLES))
except ValueError:  # e.g. TinyBERT_4L_zh: a BERT checkpoint whose config.json has no model_type
    from transformers import BertTokenizer, BertForSequenceClassification
    tok = BertTokenizer.from_pretrained(repo)
    model = BertForSequenceClassification.from_pretrained(repo, num_labels=len(ROLES))
params = sum(p.numel() for p in model.parameters())
def enc(rs):
    return tok([r["prev"] or "无" for r in rs], [r["text"] for r in rs], truncation=True, max_length=64, padding="max_length", return_tensors="pt")
cnt = np.bincount([ROLES.index(r["role"]) for r in tr], minlength=len(ROLES))
cw = torch.tensor((len(tr) / (len(ROLES) * np.maximum(cnt, 1))) ** 0.5, dtype=torch.float32)
opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=0.01)
X = enc(tr); y = torch.tensor([ROLES.index(r["role"]) for r in tr])
steps = epochs * ((len(tr) + 31) // 32); sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: min(1.0, (s + 1) / (0.06 * steps)) * max(0.0, 1 - s / steps))
t0 = time.time(); model.train()
for ep in range(epochs):
    perm = torch.randperm(len(tr))
    for i in range(0, len(tr), 32):
        b = perm[i:i + 32]
        logits = model(input_ids=X["input_ids"][b], attention_mask=X["attention_mask"][b], token_type_ids=X.get("token_type_ids")[b] if "token_type_ids" in X else None).logits
        loss = torch.nn.functional.cross_entropy(logits, y[b], weight=cw)
        loss.backward(); torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0); opt.step(); sched.step(); opt.zero_grad()
    print(f"[enc] {repo} epoch {ep + 1} loss {loss.item():.3f} {time.time() - t0:.0f}s", flush=True)
model.eval()
def predict(rs):
    ps = []
    with torch.no_grad():
        for i in range(0, len(rs), 64):
            e = enc(rs[i:i + 64]); ps.append(torch.softmax(model(**e).logits, -1).numpy())
    return np.concatenate(ps) if ps else np.zeros((0, len(ROLES)))
def evaluate(rs, name):
    P = predict(rs); p = P.argmax(1); g = np.array([ROLES.index(r["role"]) for r in rs])
    f1 = [2 * ((p == c) & (g == c)).sum() / max(1, 2 * ((p == c) & (g == c)).sum() + ((p == c) & (g != c)).sum() + ((p != c) & (g == c)).sum()) for c in range(len(ROLES)) if (g == c).any()]
    return {"set": name, "n": len(rs), "acc": round(100 * float((p == g).mean()), 1), "macroF1": round(100 * float(np.mean(f1)), 1)}
ev = [evaluate(vg, "val-gen"), evaluate(va, "val (blind 2, aligned)")]
# ONNX export + INT8
dummy = enc(tr[:2]); names = [k for k in ("input_ids", "attention_mask", "token_type_ids") if k in dummy]
fp32 = os.path.join(out, "model.fp32.onnx"); int8 = os.path.join(out, "model.onnx")
torch.onnx.export(model, tuple(dummy[k] for k in names), fp32, input_names=names, output_names=["logits"], dynamic_axes={k: {0: "b", 1: "t"} for k in names} | {"logits": {0: "b"}}, opset_version=17)
from onnxruntime.quantization import quantize_dynamic, QuantType
quantize_dynamic(fp32, int8, weight_type=QuantType.QInt8)
tok.save_pretrained(out)
import onnxruntime as ort
so = ort.SessionOptions(); so.intra_op_num_threads = 1; so.inter_op_num_threads = 1
sess = ort.InferenceSession(int8, so)
def ort_probs(rs):
    out_ = []
    for i in range(0, len(rs), 64):
        e = tok([r["prev"] or "无" for r in rs[i:i + 64]], [r["text"] for r in rs[i:i + 64]], truncation=True, max_length=64, padding=True, return_tensors="np")
        z = sess.run(None, {k: e[k].astype(np.int64) for k in names})[0]; z = np.exp(z - z.max(1, keepdims=True)); out_.append(z / z.sum(1, keepdims=True))
    return np.concatenate(out_)
lat = []
for r in va[:60]:
    e = tok([r["prev"] or "无"], [r["text"]], truncation=True, max_length=64, return_tensors="np"); t = time.perf_counter(); sess.run(None, {k: e[k].astype(np.int64) for k in names}); lat.append((time.perf_counter() - t) * 1000)
P8 = ort_probs(va); g = np.array([ROLES.index(r["role"]) for r in va])
report = {"repo": repo, "params": params, "epochs": epochs, "lr": lr, "trainSeconds": round(time.time() - t0), "eval": ev, "int8": {"bytes": os.path.getsize(int8), "fp32Bytes": os.path.getsize(fp32), "valAcc": round(100 * float((P8.argmax(1) == g).mean()), 1), "latencyMsP50": round(float(np.median(lat)), 2), "latencyMsP95": round(float(np.percentile(lat, 95)), 2), "threads": 1}, "peakRssMB": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)}
# replay file for the node bench: role + probability for every clause it will ask about
pr = [json.loads(l) for l in open("ml/data/predict.jsonl")] if os.path.exists("ml/data/predict.jsonl") else []
if pr:
    PP = ort_probs(pr)
    json.dump({f'{r["prev"]}\u0001{r["text"]}': [ROLES[int(q.argmax())], round(float(q.max()), 4), [round(float(x), 4) for x in q]] for r, q in zip(pr, PP)}, open(os.path.join(out, "predictions.json"), "w"), ensure_ascii=False)
json.dump(report, open(os.path.join(out, "report.json"), "w"), ensure_ascii=False, indent=1)
print("HAIZ_ENCODER " + json.dumps(report, ensure_ascii=False), flush=True)
