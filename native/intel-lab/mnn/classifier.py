# Round 2 experiment: a tiny task-vs-chatter classifier. Input cls.json = every sample with {set, text, task (gold), core (Core v2.1 said task)}.
# Trained on dev+test only; evaluated on blind set 1 (spent) and blind set 2 (run once, nothing tuned on it).
import json, numpy as np
D = json.load(open("cls.json"))
def grams(t): t = f"^{t}$"; return {t[i:i+n] for n in (1, 2, 3) for i in range(len(t) - n + 1)}
train = [r for r in D if r["set"] in ("dev", "test")]
vocab = {g: i for i, g in enumerate(sorted({g for r in train for g in grams(r["text"])}))}
def X(rows):
    m = np.zeros((len(rows), len(vocab)), np.float32)
    for k, r in enumerate(rows):
        for g in grams(r["text"]):
            if g in vocab: m[k, vocab[g]] = 1
    return m / np.maximum(1, np.sqrt(m.sum(1, keepdims=True)))
Xt, yt = X(train), np.array([r["task"] for r in train], np.float32)
w = np.zeros(len(vocab), np.float32); b = 0.0
pos = yt.mean(); cw = np.where(yt == 1, 0.5 / pos, 0.5 / (1 - pos))  # balance 290 tasks vs 40 chatter
for it in range(3000):
    p = 1 / (1 + np.exp(-(Xt @ w + b))); g = (p - yt) * cw
    w -= 0.5 * (Xt.T @ g / len(yt) + 1e-3 * w); b -= 0.5 * g.mean()
def f1(pred, gold):  # F1 of the "not a task" class, as in the bench
    tp = sum((not p) and (not g) for p, g in zip(pred, gold)); fp = sum((not p) and g for p, g in zip(pred, gold)); fn = sum(p and (not g) for p, g in zip(pred, gold))
    pr, rc = tp / max(1, tp + fp), tp / max(1, tp + fn); return round(100 * 2 * pr * rc / max(1e-9, pr + rc), 1)
res = {"model": "char 1-3 gram logistic regression", "features": len(vocab), "sizeKB": round(len(vocab) * 4 / 1024), "trainedOn": "dev+test (330)"}
for s in ("blind1", "blind2"):
    rows = [r for r in D if r["set"] == s]; p = (1 / (1 + np.exp(-(X(rows) @ w + b)))) > 0.5
    gold = [r["task"] for r in rows]
    res[s] = {"classifierIrrF1": f1(list(p), gold), "coreIrrF1": f1([r["core"] for r in rows], gold), "classifierAcc": round(100 * np.mean(p == np.array(gold)), 1), "coreAcc": round(100 * np.mean(np.array([r["core"] for r in rows]) == np.array(gold)), 1),
              "wrong": [r["text"] for r, q in zip(rows, p) if q != r["task"]]}
print(json.dumps(res, ensure_ascii=False, indent=1))
json.dump(res, open("cls-result.json", "w"), ensure_ascii=False, indent=1)
