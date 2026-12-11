"""Shared: normalisation, OCR-line ↔ gold-row assignment, quantity tokens."""
import re, unicodedata
from shapely.geometry import Polygon

SUP = str.maketrans({"−": "-", "–": "-", "—": "-", "，": ",", "。": ".", "：": ":", "；": ";", "（": "(", "）": ")", "　": " ", "＝": "=", "ｌ": "l", "'": "′", "’": "′"})


def norm(s, fold_case=False):
    s = unicodedata.normalize("NFKC", s).translate(SUP)
    s = re.sub(r"\s+", "", s)
    s = s.replace("^", "").replace("_", "").replace("{", "").replace("}", "")
    return s.lower() if fold_case else s


QTY = re.compile(r"\d+(?:\.\d+)?(?:×10\d+)?(?:[a-zA-ZΩ°′/·]+-?\d*)*")


def quantities(flat):
    return [m.group(0) for m in QTY.finditer(norm(flat)) if not m.group(0).isdigit() or len(m.group(0)) > 1]


def poly(q):
    p = Polygon(q)
    return p if p.is_valid else p.buffer(0)


def assign(gold_page, ocr_lines, thr=0.3):
    """returns rows (list of dicts with line index, row index, visible, poly) and for every OCR line the
    (line, row) it belongs to, 'figure', 'hidden' (partial/out row) or None (an insertion)."""
    rows = []
    for li, l in enumerate(gold_page["lines"]):
        for ri, r in enumerate(l["rows"]):
            rows.append({"li": li, "ri": ri, "vis": r["visible"], "poly": poly(r["quad"]), "box": r["box"]})
    figs = [Polygon([(f[0], f[1]), (f[2], f[1]), (f[2], f[3]), (f[0], f[3])]) for f in gold_page.get("figures", [])]
    out = []
    for o in ocr_lines:
        p = poly(o["quad"])
        a = max(p.area, 1.0)
        best, bv = None, 0.0
        for k, r in enumerate(rows):
            v = p.intersection(r["poly"]).area / a
            if v > bv:
                best, bv = k, v
        if best is not None and bv >= thr:
            r = rows[best]
            out.append((r["li"], r["ri"]) if r["vis"] == "full" else "hidden")
        elif any(p.intersection(f).area / a > 0.3 for f in figs):
            out.append("figure")
        else:
            out.append(None)
    return rows, out


def page_hyp(gold_page, ocr_lines):
    """hyp text per (li, ri), ordered left→right, plus insertions"""
    rows, asg = assign(gold_page, ocr_lines)
    hyp, ins, fig = {}, [], 0
    for o, a in zip(ocr_lines, asg):
        if isinstance(a, tuple):
            hyp.setdefault(a, []).append(o)
        elif a is None:
            ins.append(o["text"])
        elif a == "figure":
            fig += 1
    for k in hyp:
        hyp[k].sort(key=lambda o: min(p[0] for p in o["quad"]))
    return rows, hyp, ins, fig
