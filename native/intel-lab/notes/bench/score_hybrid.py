"""Score the hybrid (PP-OCR text + VLM re-read of the pipeline's own formula crops).
python3 -I bench/score_hybrid.py <img_dir> <vlm_hybrid.json>"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from match import norm, assign  # noqa: E402
from score_vlm import flat_latex  # noqa: E402

img_dir, path = sys.argv[1:3]
G = {g["image"]: g for g in json.load(open(os.path.join(img_dir, "gold.json")))}
d = json.load(open(path))
n = ocr_ok = vlm_ok = agree = agree_ok = disagree = disagree_vlm_ok = disagree_ocr_ok = flagged_wrong = 0
rows = []
for r in d["results"]:
    g = G[r["image"]]
    x0, y0, x1, y1 = r["box"]
    _, a = assign(g, [{"quad": [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]}], thr=0.2)
    if not isinstance(a[0], tuple):
        continue
    gl = g["lines"][a[0][0]]
    gt = norm(gl["flat"])
    v = norm(flat_latex(r["text"].replace("\n", " ")))
    o = norm(r["ocr"])
    n += 1; ocr_ok += o == gt; vlm_ok += v == gt
    if o == v:
        agree += 1; agree_ok += o == gt
    else:
        disagree += 1; disagree_vlm_ok += v == gt; disagree_ocr_ok += o == gt
    rows.append((r["image"], gl["flat"], r["ocr"], v, "agree" if o == v else "differ"))
pc = lambda a, b: round(100 * a / b, 1) if b else None
print(json.dumps({"items": n, "ocr_exact": pc(ocr_ok, n), "vlm_exact": pc(vlm_ok, n), "agree": agree, "agree_and_right": agree_ok,
                  "differ": disagree, "differ_vlm_right": disagree_vlm_ok, "differ_ocr_right": disagree_ocr_ok,
                  "ms_p50": sorted(x["ms"] for x in d["results"])[len(d["results"]) // 2]}, ensure_ascii=False, indent=1))
for x in rows: print(*x, sep="  |  ")
