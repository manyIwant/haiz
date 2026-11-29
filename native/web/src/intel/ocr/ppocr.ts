/**
 * PP-OCRv4 mobile (det + rec, Apache-2.0, RapidOCR's ONNX packaging), engine-agnostic.
 * Pixels in, lines of text with their boxes out. The caller supplies `run` (native ONNX Runtime on
 * Android, onnxruntime-web in a browser, onnxruntime-node in the lab), so this file is pure code
 * and is tested against the real model files in the lab.
 *
 * Simplification, stated honestly: instead of DB's polygon contours each text region is a
 * connected component of the probability map, boxed as a rotated rectangle along its principal
 * axis. That covers screenshots and photos tilted by a few degrees; curved or perspective-warped
 * text reads worse than in full PaddleOCR.
 */
export type Rgba = { width: number; height: number; data: Uint8ClampedArray | Uint8Array };
/** rec is asked for the arg-max of the last axis (a line is ~120 × 6625 scores); a runner may ignore that and return the full scores */
export type Run = (model: "det" | "rec", input: { data: Float32Array; dims: number[] }, o?: { reduce?: "argmax-last" }) => Promise<{ data: Float32Array; dims: number[]; argmax?: Int32Array }>;
/** x/y/w/h: axis-aligned bounds (reading order). cx/cy/len/thick/angle: the rotated rectangle that is read. */
export type OcrBox = { x: number; y: number; w: number; h: number; score: number; cx: number; cy: number; len: number; thick: number; angle: number };
export type OcrLine = { text: string; conf: number; box: OcrBox };
export type OcrResult = { text: string; lines: OcrLine[]; ms: { det: number; rec: number; total: number }; size: [number, number] };

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** bilinear sample of channel c at (x, y) */
function px(img: Rgba, x: number, y: number, c: number) {
  const W = img.width, H = img.height;
  x = Math.min(Math.max(x, 0), W - 1); y = Math.min(Math.max(y, 0), H - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, W - 1), y1 = Math.min(y0 + 1, H - 1);
  const fx = x - x0, fy = y - y0, d = img.data;
  const a = d[(y0 * W + x0) * 4 + c], b = d[(y0 * W + x1) * 4 + c], e = d[(y1 * W + x0) * 4 + c], f = d[(y1 * W + x1) * 4 + c];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (e * (1 - fx) + f * fx) * fy;
}

/** det input: longest side ≤ maxSide, both sides multiples of 32, BGR order normalised like PaddleOCR */
export function detInput(img: Rgba, maxSide = 960) {
  const r = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(32, Math.round((img.width * r) / 32) * 32), h = Math.max(32, Math.round((img.height * r) / 32) * 32);
  const sx = img.width / w, sy = img.height / h, plane = w * h;
  const out = new Float32Array(3 * plane);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = (x + 0.5) * sx - 0.5, Y = (y + 0.5) * sy - 0.5, i = y * w + x;
    for (let k = 0; k < 3; k++) { const c = 2 - k; out[k * plane + i] = (px(img, X, Y, c) / 255 - MEAN[k]) / STD[k]; }
  }
  return { data: out, dims: [1, 3, h, w], sx, sy };
}

/** probability map → boxes in the original image's pixels */
export function detBoxes(prob: Float32Array, w: number, h: number, sx: number, sy: number, o: { thresh?: number; boxThresh?: number; unclip?: number; minSide?: number } = {}): OcrBox[] {
  const thresh = o.thresh ?? 0.3, boxThresh = o.boxThresh ?? 0.5, unclip = o.unclip ?? 1.6, minSide = o.minSide ?? 3;
  const lab = new Int32Array(w * h);
  const boxes: OcrBox[] = [];
  const stack: number[] = [], pts: number[] = [];
  let id = 0;
  for (let s = 0; s < w * h; s++) {
    if (lab[s] || prob[s] <= thresh) continue;
    id++; lab[s] = id; stack.push(s); pts.length = 0;
    let sum = 0, mx = 0, my = 0;
    while (stack.length) {
      const p = stack.pop()!, x = p % w, y = (p - x) / w;
      sum += prob[p]; pts.push(p); mx += x; my += y;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of nb) if (q >= 0 && !lab[q] && prob[q] > thresh) { lab[q] = id; stack.push(q); }
    }
    const n = pts.length;
    if (n < minSide * minSide || sum / n < boxThresh) continue;
    mx /= n; my /= n;
    let cxx = 0, cyy = 0, cxy = 0;
    for (const p of pts) { const dx = (p % w) - mx, dy = Math.floor(p / w) - my; cxx += dx * dx; cyy += dy * dy; cxy += dx * dy; }
    let a = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
    if (Math.abs(a) > Math.PI / 4) a = 0; // a tall blob: read it upright (vertical text is out of scope)
    const ca = Math.cos(a), sa = Math.sin(a);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of pts) { const dx = (p % w) - mx, dy = Math.floor(p / w) - my, u = dx * ca + dy * sa, v = -dx * sa + dy * ca; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    let L = u1 - u0 + 1, Tk = v1 - v0 + 1;
    if (Math.min(L, Tk) < minSide) continue;
    // unclip like DB: grow by area * ratio / perimeter
    const d = (L * Tk * unclip) / (2 * (L + Tk));
    const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
    const cx = mx + uc * ca - vc * sa + 0.5, cy = my + uc * sa + vc * ca + 0.5;
    L += 2 * d; Tk += 2 * d;
    const hx = Math.abs(ca) * L / 2 + Math.abs(sa) * Tk / 2, hy = Math.abs(sa) * L / 2 + Math.abs(ca) * Tk / 2;
    const X0 = Math.max(0, cx - hx), Y0 = Math.max(0, cy - hy), X1 = Math.min(w, cx + hx), Y1 = Math.min(h, cy + hy);
    // sx and sy differ slightly; average them for the rotated frame
    const sc = (sx + sy) / 2;
    boxes.push({ x: X0 * sx, y: Y0 * sy, w: (X1 - X0) * sx, h: (Y1 - Y0) * sy, score: sum / n, cx: cx * sx, cy: cy * sy, len: L * sc, thick: Tk * sc, angle: a });
  }
  return boxes;
}

/** rec input for one box: height 48, width by aspect (capped), BGR, (x/255-0.5)/0.5 */
export function recInput(img: Rgba, b: OcrBox, maxW = 960) {
  const H = 48, W = Math.min(maxW, Math.max(16, Math.ceil((H * b.len) / Math.max(1, b.thick))));
  const out = new Float32Array(3 * H * W), plane = H * W;
  const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = ((x + 0.5) / W - 0.5) * b.len, v = ((y + 0.5) / H - 0.5) * b.thick;
    const X = b.cx + u * ca - v * sa - 0.5, Y = b.cy + u * sa + v * ca - 0.5;
    for (let k = 0; k < 3; k++) out[k * plane + y * W + x] = (px(img, X, Y, 2 - k) / 255 - 0.5) / 0.5;
  }
  return { data: out, dims: [1, 3, H, W] };
}

/** CTC greedy decode; class 0 is blank, the last class is a space */
export function ctc(probs: Float32Array, T: number, C: number, keys: string[]) {
  let text = "", prev = -1, conf = 0, n = 0;
  for (let t = 0; t < T; t++) {
    let best = 0, bv = -Infinity;
    for (let c = 0; c < C; c++) { const v = probs[t * C + c]; if (v > bv) { bv = v; best = c; } }
    if (best !== 0 && best !== prev) { text += best - 1 < keys.length ? keys[best - 1] : " "; conf += bv; n++; }
    prev = best;
  }
  return { text, conf: n ? conf / n : 0 };
}

/** CTC decode from per-step arg-max / max (what the reduced runner returns) */
export function ctcArg(idx: Int32Array, val: Float32Array, C: number, keys: string[]) {
  let text = "", prev = -1, conf = 0, n = 0;
  for (let t = 0; t < idx.length; t++) {
    const best = idx[t];
    if (best !== 0 && best !== prev) { text += best - 1 < keys.length ? keys[best - 1] : " "; conf += val[t]; n++; }
    prev = best;
  }
  return { text, conf: n ? conf / n : 0 };
}

/** reading order: rows by vertical overlap, then left to right; same-row pieces join with a space only between Latin/digits */
export function arrange(lines: OcrLine[]): string {
  const rows: OcrLine[][] = [];
  for (const l of [...lines].sort((a, b) => a.box.y - b.box.y)) {
    const cy = l.box.cy;
    const row = rows.find((r) => { const f = r[0].box; return Math.abs(cy - f.cy) < f.thick / 2; });
    row ? row.push(l) : rows.push([l]);
  }
  return rows.map((r) => r.sort((a, b) => a.box.cx - b.box.cx).reduce((s, l) => s + (s && /[\w.]$/.test(s) && /^[\w]/.test(l.text) ? " " : "") + l.text, "")).join("\n");
}

export function parseKeys(txt: string) { return txt.replace(/\r/g, "").split("\n").filter((x, i, a) => !(i === a.length - 1 && x === "")); }

export async function recognize(img: Rgba, run: Run, keys: string[], o: { maxSide?: number; minConf?: number } = {}): Promise<OcrResult> {
  const t0 = now();
  const di = detInput(img, o.maxSide ?? 960);
  const pm = await run("det", di);
  const [, , h, w] = pm.dims;
  const boxes = detBoxes(pm.data, w, h, di.sx, di.sy);
  const t1 = now();
  const lines: OcrLine[] = [];
  for (const b of boxes) {
    const r = await run("rec", recInput(img, b), { reduce: "argmax-last" });
    const d = r.argmax ? ctcArg(r.argmax, r.data, keys.length + 2, keys) : ctc(r.data, r.dims[1], r.dims[2], keys);
    if (d.text.trim() && d.conf >= (o.minConf ?? 0.5)) lines.push({ text: d.text.trim(), conf: d.conf, box: b });
  }
  const t2 = now();
  return { text: arrange(lines), lines, ms: { det: t1 - t0, rec: t2 - t1, total: t2 - t0 }, size: [img.width, img.height] };
}
