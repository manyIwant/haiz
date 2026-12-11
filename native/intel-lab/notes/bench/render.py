"""HAIZ Notes Bench · render authored note pages into photographed-looking images with exact gold.

python3 -I bench/render.py <out_dir> [dev|test|all]

For every page and condition it writes <id>-<cond>.jpg and one gold.json for the whole set:
  page: id, subject, ko, condition, font, size
  lines[]: kind, text (linear, ^ and _ kept), flat (what a reader should read), crit, bad, aside,
           struck (struck-through text present in the image, not in gold), rows[] with
           quad (4 points in image pixels), box (axis-aligned), flat (row's share of the text),
           visible: full | partial | out

Honest limits, also in the report: the handwriting is three OFL handwriting fonts with per-glyph
jitter, not real hands. Real photos are needed to confirm any number measured here.
"""
import json, math, os, random, sys, hashlib
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "data"))
import notes_src as SRC  # noqa: E402

FONTS = ["LongCang-Regular.ttf", "ZhiMangXing-Regular.ttf", "MaShanZheng-Regular.ttf"]
FALLBACK = "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"
CONDS = ["clean", "tilt", "shadow", "blur", "curve", "glare", "board", "cut"]
KIND = {"#": "heading", "##": "subheading", "D": "definition", "F": "formula", "E": "equation", "V": "value",
        "X": "example", "M": "method", "!": "pitfall", "Q": "question", "R": "relation", "C": "concept", "T": "text"}

W, MAIN_X0, MAIN_X1, SIDE_X0, SIDE_X1 = 1600, 90, 1200, 1250, 1560
ROW, TOP, BASE = 78, 120, 46

_font_cache = {}
def font(name, size):
    k = (name, int(size))
    if k not in _font_cache:
        path = name if name.startswith("/") else os.path.join(ROOT, "fonts", name)
        _font_cache[k] = ImageFont.truetype(path, int(size))
    return _font_cache[k]

_cmap = {}
def has_glyph(name, ch):
    if name not in _cmap:
        from fontTools.ttLib import TTFont
        path = name if name.startswith("/") else os.path.join(ROOT, "fonts", name)
        _cmap[name] = TTFont(path, fontNumber=0).getBestCmap()
    return ord(ch) in _cmap[name]

# ---------------------------------------------------------------- markup → layout tree
def parse_math(s, i=0, stop=None):
    """returns (nodes, i). node: ('c', ch) | ('sup', nodes) | ('sub', nodes) | ('frac', a, b) | ('sqrt', nodes) | ('strike', nodes)"""
    out = []
    while i < len(s):
        ch = s[i]
        if stop and ch == stop:
            return out, i + 1
        if s.startswith("~~", i):
            j = s.index("~~", i + 2)
            out.append(("strike", [("c", c) for c in s[i + 2:j]]))
            i = j + 2
        elif ch in "^_" and i + 1 < len(s) and s[i + 1] == "{":
            sub, i = parse_math(s, i + 2, "}")
            out.append(("sup" if ch == "^" else "sub", sub))
        elif s.startswith("\\frac{", i):
            a, i = parse_math(s, i + 6, "}")
            assert s[i] == "{"
            b, i = parse_math(s, i + 1, "}")
            out.append(("frac", a, b))
        elif s.startswith("\\sqrt{", i):
            a, i = parse_math(s, i + 6, "}")
            out.append(("sqrt", a))
        else:
            out.append(("c", ch)); i += 1
    return out, i

def linear(nodes, flat=False):
    """gold linear text. flat=True drops ^ and _ (what a reader is scored on)."""
    r = ""
    for n in nodes:
        t = n[0]
        if t == "c": r += n[1]
        elif t == "strike": pass
        elif t == "sup": r += ("" if flat else "^") + wrap(linear(n[1], flat), flat)
        elif t == "sub": r += ("" if flat else "_") + wrap(linear(n[1], flat), flat)
        elif t == "sqrt": r += "√" + paren(linear(n[1], flat))
        elif t == "frac":
            a, b = linear(n[1], flat), linear(n[2], flat)
            r += paren(a) + "/" + paren(b)
    return r

def wrap(x, flat):
    return x if flat or len(x) <= 1 else "{" + x + "}"

def paren(x):
    return "(" + x + ")" if any(c in x for c in "+-") else x

def struck_text(nodes):
    return "".join("".join(c[1] for c in n[1]) for n in nodes if n[0] == "strike")

# ---------------------------------------------------------------- glyph drawing with jitter
class Pen:
    def __init__(self, img, fontname, rng, ink, jitter=1.0):
        self.img, self.fn, self.rng, self.ink, self.j = img, fontname, rng, ink, jitter

    def glyph(self, ch, x, y_base, size, draw=True):
        """draw one character with its baseline at y_base; returns advance"""
        fn = self.fn if has_glyph(self.fn, ch) else FALLBACK
        sz = size * (0.88 if fn == FALLBACK else 1.0) * (1 + self.rng.uniform(-0.06, 0.06) * self.j)
        f = font(fn, sz)
        if ch == " ":
            return size * 0.35
        bbox = f.getbbox(ch)
        adv = f.getlength(ch)
        if not draw:
            return adv * (1 + self.rng.uniform(-0.03, 0.05))
        pad = int(size * 0.6)
        tile = Image.new("L", (int(adv + 2 * pad), int(size * 1.6 + 2 * pad)), 0)
        ImageDraw.Draw(tile).text((pad, pad), ch, font=f, fill=255)
        ang = self.rng.uniform(-4, 4) * self.j
        tile = tile.rotate(ang, resample=Image.BICUBIC, center=(pad + adv / 2, pad + size * 0.8))
        asc = f.getmetrics()[0]
        dy = self.rng.uniform(-2.5, 2.5) * self.j
        px, py = int(x - pad), int(y_base - asc - pad + dy)
        col = Image.new("RGB", tile.size, self.ink)
        self.img.paste(col, (px, py), tile)
        return adv * (1 + self.rng.uniform(-0.03, 0.05))

def measure(pen, nodes, size):
    """width, ascent above baseline, descent below baseline (no drawing)"""
    w, up, dn = 0.0, size * 0.78, size * 0.22
    for n in nodes:
        t = n[0]
        if t == "c":
            fn = pen.fn if has_glyph(pen.fn, n[1]) else FALLBACK
            w += font(fn, size).getlength(n[1]) if n[1] != " " else size * 0.35
        elif t == "strike":
            a, u, d = measure(pen, n[1], size); w += a
        elif t in ("sup", "sub"):
            a, u, d = measure(pen, n[1], size * 0.6); w += a + 2
            if t == "sup": up = max(up, size * 0.45 + u)
            else: dn = max(dn, size * 0.25 + d)
        elif t == "sqrt":
            a, u, d = measure(pen, n[1], size); w += a + size * 0.6; up = max(up, u + 6)
        elif t == "frac":
            a, ua, da = measure(pen, n[1], size * 0.78)
            b, ub, db = measure(pen, n[2], size * 0.78)
            w += max(a, b) + 10
            up = max(up, size * 0.3 + ua + da + 4); dn = max(dn, -size * 0.3 + ub + db + 8)
    return w, up, dn

def render(pen, nodes, x, yb, size):
    """draws nodes on baseline yb starting at x; returns x after"""
    d = ImageDraw.Draw(pen.img)
    for n in nodes:
        t = n[0]
        if t == "c":
            x += pen.glyph(n[1], x, yb, size)
        elif t == "strike":
            x0 = x
            x = render(pen, n[1], x, yb, size)
            for k in range(2):
                yy = yb - size * 0.32 + pen.rng.uniform(-4, 4)
                d.line([(x0 - 4, yy + pen.rng.uniform(-3, 3)), (x + 4, yy + pen.rng.uniform(-3, 3))], fill=pen.ink, width=3)
        elif t == "sup":
            x = render(pen, n[1], x + 1, yb - size * 0.42, size * 0.6) + 1
        elif t == "sub":
            x = render(pen, n[1], x + 1, yb + size * 0.22, size * 0.6) + 1
        elif t == "sqrt":
            a, u, dd = measure(pen, n[1], size)
            top = yb - u - 4
            d.line([(x, yb - size * 0.3), (x + size * 0.15, yb - size * 0.35), (x + size * 0.3, yb + 4), (x + size * 0.5, top), (x + size * 0.6 + a + 4, top)], fill=pen.ink, width=3)
            x = render(pen, n[1], x + size * 0.6, yb, size)
        elif t == "frac":
            s2 = size * 0.78
            a, ua, da = measure(pen, n[1], s2)
            b, ub, db = measure(pen, n[2], s2)
            wmax = max(a, b) + 6
            bar = yb - size * 0.3
            render(pen, n[1], x + 5 + (wmax - a) / 2, bar - da - 6, s2)
            render(pen, n[2], x + 5 + (wmax - b) / 2, bar + ub + 8, s2)
            d.line([(x + 2, bar + pen.rng.uniform(-2, 2)), (x + wmax + 6, bar + pen.rng.uniform(-2, 2))], fill=pen.ink, width=3)
            x += wmax + 10
    return x

# ---------------------------------------------------------------- one page
def split_line(raw):
    tags = set()
    s = raw.strip()
    while s.endswith("@crit") or s.endswith("@bad"):
        for t in ("@crit", "@bad"):
            if s.endswith(t): tags.add(t[1:]); s = s[: -len(t)].rstrip()
    aside = s.startswith(">")
    if aside: s = s[1:]
    if s.startswith("## "): code, body = "##", s[3:]
    elif s.startswith("# "): code, body = "#", s[2:]
    else: code, body = s.split(": ", 1)
    return KIND[code], body, tags, aside

def wrap_nodes(pen, nodes, size, width):
    """break a logical line into rows at character nodes (never inside frac/sup)"""
    rows, cur, w = [], [], 0.0
    for n in nodes:
        a = measure(pen, [n], size)[0]
        if cur and w + a > width:
            # back off to the last space if close
            rows.append(cur); cur, w = [], 0.0
            if n == ("c", " "): continue
        cur.append(n); w += a
    if cur: rows.append(cur)
    return rows

def compose(page, fontname, seed, board=False):
    rng = random.Random(seed)
    ink = (236, 236, 228) if board else rng.choice([(25, 28, 38), (22, 45, 120), (30, 30, 30)])
    head_ink = (240, 200, 120) if board else rng.choice([ink, (170, 35, 30)])
    parsed = []
    for raw in page["lines"]:
        kind, body, tags, aside = split_line(raw)
        nodes, _ = parse_math(body)
        parsed.append((kind, body, tags, aside, nodes))
    # first pass: rows
    tmp = Image.new("RGB", (10, 10))
    pen = Pen(tmp, fontname, random.Random(seed + 1), ink)
    H = TOP + ROW * (sum(2 if any(n[0] == "frac" for n in p[4]) else 1 for p in parsed) * 2 + 4)
    bg = (38, 64, 52) if board else (247, 244, 236)
    img = Image.new("RGB", (W, H), bg)
    d = ImageDraw.Draw(img)
    if not board:
        for y in range(TOP + ROW, H, ROW):
            d.line([(40, y), (W - 40, y)], fill=(196, 210, 222), width=2)
        d.line([(SIDE_X0 - 20, 40), (SIDE_X0 - 20, H - 40)], fill=(225, 170, 170), width=2)
    pen = Pen(img, fontname, random.Random(seed + 2), ink)
    lines, y_main, last_main_y = [], TOP, TOP
    for kind, body, tags, aside, nodes in parsed:
        size = BASE + (10 if kind == "heading" else 0)
        x0, x1 = (SIDE_X0, SIDE_X1) if aside else (MAIN_X0, MAIN_X1)
        indent = 0 if kind in ("heading", "subheading") else 24
        rows_nodes = wrap_nodes(pen, nodes, size, x1 - x0 - indent - 10)
        rows = []
        y = last_main_y if aside else y_main
        pen.ink = head_ink if kind == "heading" else ink
        for rn in rows_nodes:
            w, up, dn = measure(pen, rn, size)
            tall = up > size * 1.05 or dn > size * 0.5
            if tall and not aside: y += ROW * 0.5
            yb = y + ROW - 14
            xs = x0 + indent + rng.uniform(-6, 10)
            if "crit" in tags and not board and rng.random() < 0.35:
                hl = Image.new("RGBA", img.size, (0, 0, 0, 0))
                ImageDraw.Draw(hl).rectangle([xs - 4, yb - size * 0.45, xs + w + 6, yb + 6], fill=(255, 226, 90, 90))
                img.paste(Image.alpha_composite(img.convert("RGBA"), hl).convert("RGB"))
                d = ImageDraw.Draw(img)
            xe = render(pen, rn, xs, yb, size)
            box = [xs - 4, yb - up - 4, xe + 4, yb + dn + 4]
            rows.append({"box": box, "flat": linear(rn, flat=True), "text": linear(rn)})
            y += ROW * (1.5 if tall and not aside else 1)
        if kind == "heading" and not board:
            yy = rows[-1]["box"][3] + 2
            d.line([(rows[0]["box"][0], yy), (rows[-1]["box"][2], yy + rng.uniform(-3, 3))], fill=head_ink, width=2)
        if not aside:
            last_main_y = y - ROW * len(rows) if rows else y
            y_main = y
        lines.append({"kind": kind, "text": linear(nodes), "flat": linear(nodes, flat=True), "crit": "crit" in tags,
                      "bad": "bad" in tags, "aside": aside, "struck": struck_text(nodes), "rows": rows, "src": body})
    # a small sketch in the side column on some pages (not text: OCR should leave it alone)
    figs = []
    if page.get("ko") in ("freefall", "monotonic") and not any(l["aside"] for l in lines):
        fx, fy = SIDE_X0 + 40, TOP + ROW * 2
        if page["ko"] == "freefall":
            for k in range(5):
                cy = fy + 10 + 8 * k * k
                d.ellipse([fx + 60 - 9, cy - 9, fx + 60 + 9, cy + 9], outline=ink, width=3)
            d.line([(fx + 120, fy), (fx + 120, fy + 220)], fill=ink, width=3)
            d.polygon([(fx + 112, fy + 205), (fx + 128, fy + 205), (fx + 120, fy + 225)], fill=ink)
            figs.append([fx + 40, fy - 10, fx + 140, fy + 230])
        else:
            pts = [(fx + 20 + t * 2.4, fy + 230 - (t - 50) ** 2 * 0.07) for t in range(0, 101, 4)]
            d.line(pts, fill=ink, width=3)
            d.line([(fx, fy + 235), (fx + 270, fy + 235)], fill=ink, width=2)
            d.line([(fx + 30, fy - 10), (fx + 30, fy + 250)], fill=ink, width=2)
            figs.append([fx, fy - 10, fx + 270, fy + 250])
    used = max([r["box"][3] for l in lines for r in l["rows"]] + [f[3] for f in figs]) + ROW
    img = img.crop((0, 0, W, int(min(H, max(used, 900)))))
    return img, lines, figs

# ---------------------------------------------------------------- conditions
def paper_noise(a, rng):
    n = np.random.default_rng(rng.randrange(1 << 30)).normal(0, 4, a.shape[:2])[..., None]
    return np.clip(a + n, 0, 255)

def apply(cond, img, lines, figs, rng):
    a = np.asarray(img).astype(np.float32)
    h, w = a.shape[:2]
    M = None
    if cond != "board":
        a = paper_noise(a, rng)
    if cond in ("tilt", "shadow", "glare", "curve"):
        # put the page on a desk and photograph it with some perspective
        pad = 140
        desk = np.zeros((h + 2 * pad, w + 2 * pad, 3), np.float32)
        desk[:] = rng.choice([(88, 78, 66), (120, 116, 108), (60, 62, 70)])
        desk[pad:pad + h, pad:pad + w] = a
        a = desk; h, w = a.shape[:2]
        k = {"tilt": 0.075, "shadow": 0.035, "glare": 0.03, "curve": 0.02}[cond]
        src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
        dst = src + np.float32([[rng.uniform(-k, k) * w, rng.uniform(-k, k) * h] for _ in range(4)])
        ang = math.radians(rng.uniform(-6, 6) if cond == "tilt" else rng.uniform(-2, 2))
        c, s = math.cos(ang), math.sin(ang)
        R = np.float32([[c, -s], [s, c]])
        dst = (dst - [w / 2, h / 2]) @ R.T + [w / 2, h / 2]
        T0 = np.float32([[1, 0, pad], [0, 1, pad], [0, 0, 1]])
        P = cv2.getPerspectiveTransform(src, dst.astype(np.float32))
        a = cv2.warpPerspective(a, P, (w, h), borderMode=cv2.BORDER_REPLICATE)
        M = P @ T0
    def tf(pts):
        p = np.float32(pts)
        if M is not None:
            p = cv2.perspectiveTransform(p[None], M)[0]
        return p
    quads = []
    for l in lines:
        for r in l["rows"]:
            x0, y0, x1, y1 = r["box"]
            q = np.float32([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])
            r["_q"] = tf(q)
    fq = [tf(np.float32([[f[0], f[1]], [f[2], f[1]], [f[2], f[3]], [f[0], f[3]]])) for f in figs]
    if cond == "curve":
        A = rng.uniform(16, 26)
        ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
        mapy = ys + A * np.sin(np.pi * xs / w) - A / 2
        mapx = xs + 6 * np.sin(np.pi * ys / h)
        a = cv2.remap(a, mapx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        def inv(p):  # forward map of a point: solve y' with y = y' + A sin(...) → y' ≈ y - A sin + A/2
            x, y = p[:, 0], p[:, 1]
            return np.stack([x - 6 * np.sin(np.pi * y / h), y - A * np.sin(np.pi * x / w) + A / 2], 1)
        for l in lines:
            for r in l["rows"]:
                q = r["_q"]
                mid = np.float32([(q[0] + q[1]) / 2, (q[2] + q[3]) / 2])
                allp = inv(np.vstack([q, mid]))
                r["_q"] = allp[:4]; r["_extra"] = allp
        fq = [inv(q) for q in fq]
        # page shading along the fold
        shade = 1 - 0.18 * np.cos(np.pi * xs / w) ** 8
        a *= shade[..., None]
    if cond == "shadow":
        ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
        g = 0.62 + 0.38 * (xs / w * rng.uniform(0.6, 1) + ys / h * rng.uniform(0, 0.4))
        a *= np.clip(g, 0, 1)[..., None]
        mask = np.zeros((h, w), np.float32)
        cx = rng.uniform(0.25, 0.6) * w
        poly = np.int32([[cx, h], [cx + w * 0.25, h * 0.45], [w, h * 0.35], [w, h]])
        cv2.fillPoly(mask, [poly], 1.0)
        mask = cv2.GaussianBlur(mask, (0, 0), 25)
        a *= (1 - 0.5 * mask)[..., None]
    if cond == "glare":
        ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
        cx, cy = rng.uniform(0.3, 0.7) * w, rng.uniform(0.25, 0.55) * h
        r2 = ((xs - cx) / (w * 0.22)) ** 2 + ((ys - cy) / (h * 0.12)) ** 2
        a = a + 235 * np.exp(-r2 * 1.6)[..., None]
    if cond == "board":
        ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
        smudge = cv2.GaussianBlur(np.random.default_rng(rng.randrange(1 << 30)).normal(0, 1, (h // 16 + 1, w // 16 + 1)).astype(np.float32), (0, 0), 2)
        smudge = cv2.resize(smudge, (w, h))
        base = np.float32([38, 64, 52])
        textmask = (a.mean(2) > 120).astype(np.float32)
        chalk = textmask * (0.75 + 0.25 * np.random.default_rng(1).random((h, w)))
        a = base + smudge[..., None] * 9 + (chalk[..., None] * (np.float32([232, 234, 226]) - base))
        a *= (0.85 + 0.15 * (1 - ((xs - w / 2) / w) ** 2))[..., None]
    if cond == "blur":
        a = cv2.GaussianBlur(a, (0, 0), 1.7)
    a = np.clip(a, 0, 255).astype(np.uint8)
    scale = 1.0
    if cond == "blur":
        scale = 0.6
    elif cond in ("tilt", "shadow", "glare", "curve"):
        scale = 1600 / a.shape[1]
    if scale != 1.0:
        a = cv2.resize(a, (int(a.shape[1] * scale), int(a.shape[0] * scale)), interpolation=cv2.INTER_AREA)
    crop = None
    if cond == "cut":
        ch, cw = int(a.shape[0] * 0.74), int(a.shape[1] * 0.93)
        a = a[:ch, :cw]
        crop = (cw, ch)
    out = Image.fromarray(a)
    H2, W2 = a.shape[:2]
    for l in lines:
        for r in l["rows"]:
            q = r.pop("_q") * scale
            ext = r.pop("_extra", None)
            pts = (ext * scale) if ext is not None else q
            r["quad"] = [[round(float(x), 1), round(float(y), 1)] for x, y in q]
            bx = [float(pts[:, 0].min()), float(pts[:, 1].min()), float(pts[:, 0].max()), float(pts[:, 1].max())]
            r["box"] = [round(v, 1) for v in bx]
            if crop:
                inside = bx[2] <= W2 and bx[3] <= H2
                none = bx[0] >= W2 or bx[1] >= H2
                r["visible"] = "full" if inside else ("out" if none else "partial")
            else:
                r["visible"] = "full"
    figs_out = [[round(float(v), 1) for v in [q[:, 0].min() * scale, q[:, 1].min() * scale, q[:, 0].max() * scale, q[:, 1].max() * scale]] for q in fq]
    return out, lines, figs_out

def main():
    out = sys.argv[1]
    which = sys.argv[2] if len(sys.argv) > 2 else "all"
    os.makedirs(out, exist_ok=True)
    sets = {"dev": SRC.DEV, "test": SRC.TEST}
    gold = []
    for sname, pages in sets.items():
        if which not in ("all", sname): continue
        for pi, page in enumerate(pages):
            for k in range(3):
                cond = CONDS[(pi * 3 + k + (0 if sname == "test" else 5)) % len(CONDS)]
                fontname = FONTS[(pi + k) % len(FONTS)]
                seed = int(hashlib.sha256(f"{sname}/{page['id']}/{cond}".encode()).hexdigest()[:8], 16)
                rng = random.Random(seed)
                img, lines, figs = compose(page, fontname, seed, board=(cond == "board"))
                img, lines, figs = apply(cond, img, lines, figs, rng)
                name = f"{page['id']}-{cond}.jpg"
                img.save(os.path.join(out, name), quality=(38 if cond == "blur" else 88))
                gold.append({"image": name, "set": sname, "id": page["id"], "subject": page["subject"], "ko": page.get("ko"),
                             "condition": cond, "font": fontname, "size": list(img.size), "lines": lines, "figures": figs})
                print(name, img.size, flush=True)
    json.dump(gold, open(os.path.join(out, "gold.json"), "w"), ensure_ascii=False, indent=0)

if __name__ == "__main__":
    main()
