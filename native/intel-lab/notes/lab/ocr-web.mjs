// PP-OCR det + rec in the browser through onnxruntime-web (WASM, CPU). Images never leave the page.
// Ported from native/web/src/intel/ocr/ppocr.ts (experiment/haiz-intelligence-unified), which is the
// app's engine-agnostic PP-OCR code: same pre/post-processing, so lab and app read alike.
// Simplification kept from the original: a text region is a connected component of the probability
// map boxed as a rotated rectangle (no polygon contours); strongly curved lines read worse.

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

function px(img, x, y, c) {
  const W = img.width, H = img.height;
  x = Math.min(Math.max(x, 0), W - 1); y = Math.min(Math.max(y, 0), H - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, W - 1), y1 = Math.min(y0 + 1, H - 1);
  const fx = x - x0, fy = y - y0, d = img.data;
  const a = d[(y0 * W + x0) * 4 + c], b = d[(y0 * W + x1) * 4 + c], e = d[(y1 * W + x0) * 4 + c], f = d[(y1 * W + x1) * 4 + c];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (e * (1 - fx) + f * fx) * fy;
}

export function detInput(img, maxSide = 960) {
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

export function detBoxes(prob, w, h, sx, sy, o = {}) {
  const thresh = o.thresh ?? 0.3, boxThresh = o.boxThresh ?? 0.5, unclip = o.unclip ?? 1.6, minSide = o.minSide ?? 3;
  const lab = new Int32Array(w * h);
  const boxes = [], stack = [], pts = [];
  let id = 0;
  for (let s = 0; s < w * h; s++) {
    if (lab[s] || prob[s] <= thresh) continue;
    id++; lab[s] = id; stack.push(s); pts.length = 0;
    let sum = 0, mx = 0, my = 0;
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p - x) / w;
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
    if (Math.abs(a) > Math.PI / 4) a = 0;
    const ca = Math.cos(a), sa = Math.sin(a);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of pts) { const dx = (p % w) - mx, dy = Math.floor(p / w) - my, u = dx * ca + dy * sa, v = -dx * sa + dy * ca; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    let L = u1 - u0 + 1, Tk = v1 - v0 + 1;
    if (Math.min(L, Tk) < minSide) continue;
    const d = (L * Tk * unclip) / (2 * (L + Tk));
    const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
    const cx = mx + uc * ca - vc * sa + 0.5, cy = my + uc * sa + vc * ca + 0.5;
    L += 2 * d; Tk += 2 * d;
    const sc = (sx + sy) / 2;
    boxes.push({ score: sum / n, cx: cx * sx, cy: cy * sy, len: L * sc, thick: Tk * sc, angle: a });
  }
  return boxes;
}

export function quadOf(b) {
  const ca = Math.cos(b.angle), sa = Math.sin(b.angle), hl = b.len / 2, ht = b.thick / 2;
  return [[-hl, -ht], [hl, -ht], [hl, ht], [-hl, ht]].map(([u, v]) => [b.cx + u * ca - v * sa, b.cy + u * sa + v * ca]);
}

export function recInput(img, b, maxW = 960) {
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

export function ctc(probs, T, C, keys) {
  let text = '', prev = -1, conf = 0, n = 0;
  for (let t = 0; t < T; t++) {
    let best = 0, bv = -Infinity;
    for (let c = 0; c < C; c++) { const v = probs[t * C + c]; if (v > bv) { bv = v; best = c; } }
    if (best !== 0 && best !== prev) { text += best - 1 < keys.length ? keys[best - 1] : ' '; conf += bv; n++; }
    prev = best;
  }
  return { text, conf: n ? conf / n : 0 };
}

/** ort: the onnxruntime-web module; det/rec: InferenceSession; keys: dictionary lines */
export async function recognize(ort, det, rec, keys, img, { maxSide = 960, minConf = 0.5, onProgress } = {}) {
  const t0 = performance.now();
  const di = detInput(img, maxSide);
  const dout = await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', di.data, di.dims) });
  const pm = dout[det.outputNames[0]];
  const [, , h, w] = pm.dims;
  const boxes = detBoxes(pm.data, w, h, di.sx, di.sy);
  const t1 = performance.now();
  onProgress?.({ stage: 'det', boxes: boxes.length, ms: t1 - t0 });
  const lines = [];
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const ri = recInput(img, b);
    const r = (await rec.run({ [rec.inputNames[0]]: new ort.Tensor('float32', ri.data, ri.dims) }))[rec.outputNames[0]];
    const d = ctc(r.data, r.dims[1], r.dims[2], keys);
    if (d.text.trim() && d.conf >= minConf) lines.push({ text: d.text.trim(), conf: d.conf, quad: quadOf(b) });
    onProgress?.({ stage: 'rec', done: i + 1, of: boxes.length, text: d.text });
  }
  return { lines, ms: { det: t1 - t0, rec: performance.now() - t1 } };
}
