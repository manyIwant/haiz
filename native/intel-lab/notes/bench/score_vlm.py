"""Score PaddleOCR-VL outputs (no positions) and, for the same images, PP-OCR runs, the same way.

python3 -I bench/score_vlm.py <img_dir> <vlm_page.json> [<vlm_formula.json>] [--ocr run.json ...]

Page text is matched line by line: every visible gold line takes the output line (or two adjacent
output lines joined) with the smallest normalised edit distance. This is generous to a model that
gives no positions: it cannot be wrong about where a line is. LaTeX is flattened to the gold's linear
form first (\\frac{a}{b} → a/b with brackets when needed, sub/superscripts inline).
"""
import json, os, re, sys
from rapidfuzz.distance import Levenshtein

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from match import norm, quantities  # noqa: E402

GREEK = {"alpha": "α", "beta": "β", "gamma": "γ", "theta": "θ", "Delta": "Δ", "pi": "π", "rho": "ρ", "Omega": "Ω", "mu": "μ", "lambda": "λ"}
SYM = {"approx": "≈", "times": "×", "cdot": "·", "infty": "∞", "to": "→", "rightarrow": "→", "uparrow": "↑", "downarrow": "↓", "leq": "≤", "geq": "≥", "prime": "′", "circ": "°", "neq": "≠", "pm": "±"}


def _group(s, i):
    """s[i] == '{' → (content, index after closing brace)"""
    d = 0
    for j in range(i, len(s)):
        if s[j] == "{": d += 1
        elif s[j] == "}":
            d -= 1
            if d == 0: return s[i + 1:j], j + 1
    return s[i + 1:], len(s)


def flat_latex(s):
    s = re.sub(r"\\(left|right)(?=[()\[\]|.])", "", s.replace("$", ""))
    s = s.replace("\\,", "").replace("\\;", "").replace("\\!", "").replace("\\ ", "")
    s = re.sub(r"\\(begin|end)\{[^}]*\}(\{[^}]*\})?", "", s)
    s = re.sub(r"\\(quad|qquad)", " ", s)
    s = re.sub(r"\\(textbf|textit|mathrm|mathit|mathbf|text|operatorname|boldsymbol)\s*", "", s)
    out, i = "", 0
    while i < len(s):
        if s.startswith("\\frac", i) or s.startswith("\\dfrac", i) or s.startswith("\\tfrac", i):
            j = s.index("{", i)
            a, j = _group(s, j)
            while j < len(s) and s[j] == " ": j += 1
            b, j = _group(s, j) if j < len(s) and s[j] == "{" else (s[j:j + 1], j + 1)
            a, b = flat_latex(a), flat_latex(b)
            par = lambda x: "(" + x + ")" if any(c in x for c in "+-") else x
            out += par(a) + "/" + par(b); i = j; continue
        if s.startswith("\\sqrt", i):
            j = s.index("{", i); a, j = _group(s, j); out += "√" + flat_latex(a); i = j; continue
        if s[i] == "\\":
            m = re.match(r"\\([A-Za-z]+)", s[i:])
            if m:
                w = m.group(1); out += GREEK.get(w, SYM.get(w, w if w in ("sin", "cos", "tan", "ln", "lg", "log") else "")); i += len(m.group(0)); continue
            i += 1; continue
        if s[i] in "^_":
            if i + 1 < len(s) and s[i + 1] == "{":
                a, j = _group(s, i + 1); out += flat_latex(a); i = j
            else:
                i += 1
            continue
        if s[i] in "{}": i += 1; continue
        out += s[i]; i += 1
    return out


def best(gl, cands):
    g = norm(gl)
    if not g: return 0, ""
    bd, bh = len(g), ""
    for h in cands:
        d = Levenshtein.distance(g, h)
        if d < bd: bd, bh = d, h
    return bd, bh


def score_page(gold, outputs, label):
    G = {g["image"]: g for g in gold}
    tot = {"text": [0, 0], "form": [0, 0], "fx": [0, 0], "qty": [0, 0], "rows": 0}
    for img, lines in outputs.items():
        g = G[img]
        cands = [norm(flat_latex(x)) for x in lines if x.strip()]
        cands += [a + b for a, b in zip(cands, cands[1:])]
        for l in g["lines"]:
            if any(r["visible"] != "full" for r in l["rows"]): continue
            d, h = best(l["flat"], cands)
            k = "form" if l["kind"] in ("formula", "equation", "value") else "text"
            tot[k][0] += d; tot[k][1] += len(norm(l["flat"]))
            if k == "form":
                tot["fx"][1] += 1; tot["fx"][0] += int(d == 0)
            for q in quantities(l["flat"]):
                tot["qty"][1] += 1; tot["qty"][0] += int(q in h)
    pc = lambda a, b: round(100 * a / b, 1) if b else None
    return {"config": label, "images": len(outputs), "cer_text": pc(*tot["text"]), "cer_formula": pc(*tot["form"]), "formula_exact": pc(*tot["fx"]), "formulas": tot["fx"][1], "qty": pc(*tot["qty"])}


def main():
    img_dir = sys.argv[1]
    gold = json.load(open(os.path.join(img_dir, "gold.json")))
    vlm = json.load(open(sys.argv[2]))
    imgs = [r["image"] for r in vlm["results"]]
    split = lambda t: [x for x in re.split(r"\n|\\\\", t)]
    rows = [score_page(gold, {r["image"]: split(r["text"]) for r in vlm["results"]}, vlm["model"] + " page")]
    ms = sorted(r["ms"] for r in vlm["results"])
    rows[0].update({"ms_p50": ms[len(ms) // 2], "ms_max": ms[-1], "peak_rss_mb": vlm["peak_rss_mb"], "weights_mb": vlm["weights_mb"]})
    if "--ocr" in sys.argv:
        for p in sys.argv[sys.argv.index("--ocr") + 1:]:
            run = json.load(open(p))
            outs = {}
            for r in run["results"]:
                if r["image"] not in imgs: continue
                ls = sorted(r["lines"], key=lambda o: (round(min(q[1] for q in o["quad"]) / 30), min(q[0] for q in o["quad"])))
                outs[r["image"]] = [o["text"] for o in ls]
            s = score_page(gold, outs, run["config"] + " (same images, same scoring)")
            ms = sorted(r["ms"]["ocr"] for r in run["results"] if r["image"] in imgs)
            s.update({"ms_p50": round(ms[len(ms) // 2]), "peak_rss_mb": run["peak_rss_mb"], "weights_mb": round(sum(m["bytes"] for m in run["models"]) / 1e6)})
            rows.append(s)
    if len(sys.argv) > 3 and sys.argv[3].endswith(".json") and not sys.argv[3].startswith("--"):
        f = json.load(open(sys.argv[3]))
        ex = [r for r in f["results"]]
        ok = sum(norm(flat_latex(r["text"])) == norm(r["gold"]) for r in ex)
        okc = sum(norm(flat_latex(r["text"])).lower() == norm(r["gold"]).lower() for r in ex)
        cer = sum(Levenshtein.distance(norm(r["gold"]), norm(flat_latex(r["text"]))) for r in ex) / max(1, sum(len(norm(r["gold"])) for r in ex))
        ms = sorted(r["ms"] for r in ex)
        rows.append({"config": f["model"] + " formula mode on gold crops", "items": len(ex), "formula_exact": round(100 * ok / len(ex), 1), "formula_exact_casefold": round(100 * okc / len(ex), 1), "cer_formula": round(100 * cer, 1), "ms_p50": ms[len(ms) // 2], "peak_rss_mb": f["peak_rss_mb"]})
    print(json.dumps(rows, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
