import json, re, sys, statistics as st
T = {s["id"]: s for s in json.load(open("test.json"))}
R = json.load(open(sys.argv[1]))
norm = lambda s: re.sub(r"[\s，,。.：:（）()·]", "", str(s or ""))
has = lambda a, b: bool(norm(a)) and bool(norm(b)) and (norm(a) in norm(b) or norm(b) in norm(a))
KIND = {"作业": "homework", "考试": "exam", "活动": "event", "截止": "deadline", "带": "bring", "通知": "notice"}
FEW = {"计算器", "数学测验"}  # titles copied from the few-shot example
def items_v0(out):
    try: j = json.loads(re.search(r"\{.*\}", out, re.S).group(0)); return [(i.get("kind"), i.get("title", "")) for i in j.get("items", [])], True
    except Exception: return [], False
def items_v1(out):
    rows = []
    for l in out.strip().splitlines():
        p = [x.strip() for x in l.split("|")]
        if len(p) >= 2 and p[0] in KIND: rows.append((KIND[p[0]], p[1]))
    return rows, True
def run(v, parse):
    tp = pred = gold = kindok = copied = empty = valid = 0; ms = []; irr_tp = irr_fp = irr_fn = 0
    for r in R:
        s = T[r["id"]]; o = r[v]["out"]; ms.append(r[v]["ms"])
        P, ok = parse(o); valid += ok
        if v == "V0":  # drop schema echoes the validator would reject
            P = [p for p in P if p[0] in KIND.values() and "|" not in str(p[0]) and p[1] not in ("简短事项", "")]
        copied += sum(1 for p in P if p[1] in FEW)
        if not P: empty += 1
        G = [] if s["irr"] else s["items"]
        pi = not P
        irr_tp += s["irr"] and pi; irr_fp += (not s["irr"]) and pi; irr_fn += s["irr"] and not pi
        used = set(); gold += len(G); pred += len(P)
        for g in G:
            k = next((i for i, p in enumerate(P) if i not in used and has(p[1], g["key"])), -1)
            if k >= 0: used.add(k); tp += 1; kindok += P[k][0] == g["kind"]
    n = len(R); P_ = 100 * tp / max(1, pred); R_ = 100 * tp / max(1, gold)
    pr = irr_tp / max(1, irr_tp + irr_fp); rc = irr_tp / max(1, irr_tp + irr_fn)
    return dict(variant=v, n=n, precision=round(P_, 1), recall=round(R_, 1), kind=round(100 * kindok / max(1, tp), 1), emptyAnswers=empty, copiedFewShot=copied, irrelevantF1=round(100 * 2 * pr * rc / max(1e-9, pr + rc), 1), validParse=valid, p50ms=round(st.median(ms)))
out = [run("V0", items_v0), run("V1", items_v1)]
# V2: classifier 是/否 → task or not
tp = fp = fn = tn = 0; ms = []
for r in R:
    s = T[r["id"]]; a = r["V2"]["out"].strip(); ms.append(r["V2"]["ms"]); yes = a.startswith("是"); task = not s["irr"]
    tp += yes and task; fp += yes and not task; fn += (not yes) and task; tn += (not yes) and not task
out.append(dict(variant="V2", n=len(R), saidYes=tp + fp, taskRecall=round(100 * tp / max(1, tp + fn), 1), chatterCaught=f"{tn}/{tn + fp}", accuracy=round(100 * (tp + tn) / len(R), 1), p50ms=round(st.median(ms))))
for o in out: print(json.dumps(o, ensure_ascii=False))
json.dump(out, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
