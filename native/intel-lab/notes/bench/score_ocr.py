"""Score OCR runs against gold.  python3 -I bench/score_ocr.py <img_dir> <run.json>... [--md]

Per run:
  CER text      character error rate on non-formula rows (Levenshtein / gold chars), NFKC, spaces dropped
  CER formula   same on formula / equation / value rows
  formula exact logical formula lines read exactly (strict case) / with case folded
  qty           number+unit tokens of the gold found in the matched reading of the same line
  struck read   rows where struck-through text was read as if it were valid
  insertions    OCR lines that belong to no visible row and no figure
  ms p50/p95    per photo, prep + OCR, CPU
"""
import json, os, sys, statistics
from rapidfuzz.distance import Levenshtein

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from match import norm, quantities, page_hyp  # noqa: E402

FORM = {"formula", "equation", "value"}


def score(gold, run):
    G = {g["image"]: g for g in gold}
    agg = {"text": [0, 0], "form": [0, 0], "fx": [0, 0, 0], "qty": [0, 0], "struck": [0, 0], "ins": 0, "ins_chars": 0, "fig": 0, "rows": [0, 0]}
    by_cond, ms = {}, []
    for r in run["results"]:
        g = G[r["image"]]
        rows, hyp, ins, fig = page_hyp(g, r["lines"])
        c = by_cond.setdefault(g["condition"], [0, 0])
        agg["ins"] += len(ins); agg["ins_chars"] += sum(len(norm(t)) for t in ins); agg["fig"] += fig
        for li, l in enumerate(g["lines"]):
            vis = [ri for ri, rr in enumerate(l["rows"]) if rr["visible"] == "full"]
            if len(vis) < len(l["rows"]):
                continue  # a line not fully in frame is not scored for reading
            full_h = ""
            for ri in vis:
                gt = norm(l["rows"][ri]["flat"])
                h = norm("".join(o["text"] for o in hyp.get((li, ri), [])))
                full_h += h
                d = Levenshtein.distance(gt, h)
                k = "form" if l["kind"] in FORM else "text"
                agg[k][0] += d; agg[k][1] += len(gt)
                c[0] += d; c[1] += len(gt)
                agg["rows"][1] += 1; agg["rows"][0] += int(d == 0)
            if l["kind"] in FORM:
                agg["fx"][2] += 1
                agg["fx"][0] += int(norm(l["flat"]) == full_h)
                agg["fx"][1] += int(norm(l["flat"], True) == full_h.lower())
            for q in quantities(l["flat"]):
                agg["qty"][1] += 1; agg["qty"][0] += int(q in full_h)
            if l["struck"]:
                agg["struck"][1] += 1; agg["struck"][0] += int(norm(l["struck"])[:2] in full_h)
        ms.append(r["ms"]["prep"] + r["ms"]["ocr"])
    ms.sort()
    pc = lambda a, b: round(100 * a / b, 1) if b else None
    return {
        "config": run["config"] + (" +prep" if run["prep"] else ""),
        "cer_text": pc(*agg["text"]), "cer_formula": pc(*agg["form"]),
        "rows_exact": pc(*agg["rows"]),
        "formula_exact": pc(agg["fx"][0], agg["fx"][2]), "formula_exact_casefold": pc(agg["fx"][1], agg["fx"][2]), "formulas": agg["fx"][2],
        "qty": pc(*agg["qty"]), "qty_n": agg["qty"][1],
        "struck_read": f"{agg['struck'][0]}/{agg['struck'][1]}",
        "insertions": agg["ins"], "insert_chars": agg["ins_chars"], "figure_lines": agg["fig"],
        "ms_p50": round(statistics.median(ms)), "ms_p95": round(ms[int(0.95 * (len(ms) - 1))]),
        "load_ms": run["load_ms"], "peak_rss_mb": run.get("peak_rss_mb"),
        "model_mb": round(sum(m["bytes"] for m in run["models"]) / 1e6, 1),
        "cer_by_condition": {k: pc(*v) for k, v in sorted(by_cond.items())},
        "images": len(run["results"]),
    }


def main():
    img_dir = sys.argv[1]
    gold = json.load(open(os.path.join(img_dir, "gold.json")))
    out = [score(gold, json.load(open(p))) for p in sys.argv[2:] if p.endswith(".json")]
    if "--md" in sys.argv:
        conds = list(out[0]["cer_by_condition"])
        print("| config | CER text | CER formula | formula exact (case-folded) | number+unit | struck read | insertions | ms p50 / p95 | peak RSS | models |")
        print("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
        for s in out:
            print(f"| {s['config']} | {s['cer_text']} | {s['cer_formula']} | {s['formula_exact']} ({s['formula_exact_casefold']}) of {s['formulas']} | {s['qty']} of {s['qty_n']} | {s['struck_read']} | {s['insertions']} | {s['ms_p50']} / {s['ms_p95']} | {s['peak_rss_mb']} MB | {s['model_mb']} MB |")
        print()
        print("| config | " + " | ".join(conds) + " |")
        print("|---|" + "---:|" * len(conds))
        for s in out:
            print(f"| {s['config']} | " + " | ".join(str(s["cer_by_condition"].get(c)) for c in conds) + " |")
    else:
        print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
