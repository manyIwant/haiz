/**
 * 错题本 · 红墨. The teacher has already marked the paper; HAIZ only has to see the red pen.
 *
 * Pure pixel arithmetic on the phone, no model and no network: find red-ink strokes, tell a cross
 * from a tick by where the ink lies inside its box, and cut the page into the paragraph each cross
 * sits in. Everything here is a proposal: the student moves the cut lines and decides what is cut.
 * A tick is never proposed; a mark it cannot read (a score, a circle, a note) is offered dashed.
 */
export type Img = { data: Uint8ClampedArray; width: number; height: number };
export type MarkKind = "cross" | "tick" | "other";
export type Mark = { x: number; y: number; w: number; h: number; kind: MarkKind; ink: number };
export type Cut = { y0: number; y1: number; x0: number; x1: number; marks: Mark[]; sure: boolean };

/** red pen on white or cream paper, also faded or photographed under warm light */
export const isRed = (r: number, g: number, b: number) => r > 110 && r - g > 55 && r - b > 40 && r - Math.max(g, b) > 0.28 * r;
const isDark = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b < 120 && !isRed(r, g, b);

/** connected red strokes, merged across small gaps, as boxes in pixels */
export function findMarks(img: Img): Mark[] {
  const { data, width: W, height: H } = img;
  const cell = Math.max(3, Math.round(Math.min(W, H) / 170));
  const gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
  const count = new Uint16Array(gw * gh);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (isRed(data[i], data[i + 1], data[i + 2])) count[((y / cell) | 0) * gw + ((x / cell) | 0)]++;
  }
  const need = Math.max(2, cell * cell * 0.06);
  const on = (gx: number, gy: number) => gx >= 0 && gy >= 0 && gx < gw && gy < gh && count[gy * gw + gx] >= need;
  const seen = new Uint8Array(gw * gh);
  const out: Mark[] = [];
  const R = 2; // join strokes up to two cells apart: the two bars of a cross, a broken tick
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    if (seen[gy * gw + gx] || !on(gx, gy)) continue;
    let x0 = gx, x1 = gx, y0 = gy, y1 = gy, n = 0;
    const q = [gy * gw + gx]; seen[q[0]] = 1;
    while (q.length) {
      const c = q.pop()!; const cx = c % gw, cy = (c / gw) | 0; n++;
      if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (on(nx, ny) && !seen[ny * gw + nx]) { seen[ny * gw + nx] = 1; q.push(ny * gw + nx); }
      }
    }
    const w = (x1 - x0 + 1) * cell, h = (y1 - y0 + 1) * cell;
    if (n < 3 || Math.max(w, h) < W * 0.012) continue;            // a speck, not a stroke
    if (w > W * 0.4 && h < w * 0.12) continue;                     // a ruled red line of the paper
    const m: Mark = { x: x0 * cell, y: y0 * cell, w: Math.min(w, W - x0 * cell), h: Math.min(h, H - y0 * cell), kind: "other", ink: n };
    m.kind = classify(img, m);
    out.push(m);
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * Where the ink lies inside the box. A cross fills all four corners; a tick has its low point left
 * of centre, reaches the top right and leaves the bottom right empty. Anything else is "other".
 */
export function classify(img: Img, m: Mark): MarkKind {
  const { data, width: W } = img;
  let n = 0, tl = 0, tr = 0, bl = 0, br = 0, lowU = 0, lowN = 0, diag = 0, anti = 0;
  const side = Math.max(m.w, m.h);
  for (let y = m.y; y < m.y + m.h; y++) for (let x = m.x; x < m.x + m.w; x++) {
    const i = (y * W + x) * 4;
    if (!isRed(data[i], data[i + 1], data[i + 2])) continue;
    const u = (x - m.x) / m.w, v = (y - m.y) / m.h;
    n++;
    if (u < 0.3 && v < 0.3) tl++; if (u > 0.7 && v < 0.3) tr++;
    if (u < 0.3 && v > 0.7) bl++; if (u > 0.7 && v > 0.7) br++;
    if (v > 0.82) { lowU += u; lowN++; }
    if (Math.abs(u - v) < 0.16) diag++;
    if (Math.abs(u + v - 1) < 0.16) anti++;
  }
  if (!n || side < 6) return "other";
  const f = (k: number) => k / n;
  const aspect = m.w / m.h;
  if (aspect > 0.45 && aspect < 2.2 && f(tl) > 0.05 && f(tr) > 0.05 && f(bl) > 0.05 && f(br) > 0.05 && f(diag) > 0.25 && f(anti) > 0.25) return "cross";
  if (aspect > 0.6 && aspect < 2.6 && f(tr) > 0.05 && f(br) < 0.03 && lowN > 0 && lowU / lowN < 0.62 && f(anti) > 0.3) return "tick";
  return "other";
}

type Band = { s: number; e: number };
/** rows of printed or written (dark) ink, joined into lines, then lines into paragraphs */
export function paragraphs(img: Img): Band[] {
  const { data, width: W, height: H } = img;
  const prof = new Uint32Array(H);
  for (let y = 0; y < H; y++) { let c = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (isDark(data[i], data[i + 1], data[i + 2])) c++; } prof[y] = c; }
  const lineMin = Math.max(1, W * 0.004), join = Math.max(2, Math.round(H * 0.004));
  const lines: Band[] = [];
  for (let y = 0; y < H; y++) {
    if (prof[y] < lineMin) continue;
    const last = lines[lines.length - 1];
    if (last && y - last.e <= join) last.e = y; else lines.push({ s: y, e: y });
  }
  const real = lines.filter((l) => l.e - l.s >= Math.max(2, H * 0.003));
  if (real.length < 2) return real;
  const gaps = real.slice(1).map((l, i) => l.s - real[i].e).sort((a, b) => a - b);
  const med = gaps[(gaps.length / 2) | 0];
  const T = Math.max(med * 1.8, H * 0.012);
  const out: Band[] = [{ ...real[0] }];
  for (const l of real.slice(1)) { const p = out[out.length - 1]; if (l.s - p.e < T) p.e = l.e; else out.push({ ...l }); }
  return out;
}

/** the paragraph a mark belongs to: the one it overlaps, else the nearest one above it */
export function proposeCuts(img: Img, marks: Mark[] = findMarks(img)): Cut[] {
  const { width: W, height: H } = img;
  const paras = paragraphs(img);
  const pad = Math.round(H * 0.008);
  const cuts: Cut[] = [];
  for (const m of marks) {
    if (m.kind === "tick") continue;
    const cy = m.y + m.h / 2;
    let p = paras.find((b) => cy >= b.s - pad && cy <= b.e + pad);
    if (!p) p = [...paras].reverse().find((b) => b.e < cy) ?? paras[0];
    let y0 = p ? Math.min(p.s, m.y) : m.y, y1 = p ? Math.max(p.e, m.y + m.h) : m.y + m.h;
    y0 = Math.max(0, y0 - pad); y1 = Math.min(H, y1 + pad);
    const same = cuts.find((c) => y0 < c.y1 && y1 > c.y0);
    if (same) { same.y0 = Math.min(same.y0, y0); same.y1 = Math.max(same.y1, y1); same.marks.push(m); same.sure = same.sure || m.kind === "cross"; continue; }
    cuts.push({ y0, y1, x0: 0, x1: W, marks: [m], sure: m.kind === "cross" });
  }
  for (const c of cuts) Object.assign(c, trimX(img, c));
  return cuts.sort((a, b) => a.y0 - b.y0);
}

/** trim the empty margins left and right of a cut, keeping a little paper */
function trimX(img: Img, c: Cut): { x0: number; x1: number } {
  const { data, width: W } = img;
  let x0 = W, x1 = 0;
  for (let y = c.y0; y < c.y1; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (isDark(r, g, b) || isRed(r, g, b)) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
  }
  if (x1 <= x0) return { x0: 0, x1: W };
  const pad = Math.round(W * 0.03);
  return { x0: Math.max(0, x0 - pad), x1: Math.min(W, x1 + pad) };
}

/** a copy with the red ink lifted off: red pixels (and their fringe) take the paper's colour */
export function liftRed(img: Img): Img {
  const { data, width: W, height: H } = img;
  const out = new Uint8ClampedArray(data);
  const mask = new Uint8Array(W * H);
  let pr = 0, pg = 0, pb = 0, pn = 0;
  for (let p = 0; p < W * H; p++) {
    const i = p * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    if (isRed(r, g, b) || (r - g > 30 && r - b > 20 && r > 140)) mask[p] = 1;
    else if (!isDark(r, g, b) && (p & 7) === 0) { pr += r; pg += g; pb += b; pn++; }
  }
  const paper = pn ? [pr / pn, pg / pn, pb / pn] : [245, 242, 234];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let hit = 0;
    for (let dy = -1; dy <= 1 && !hit; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && xx >= 0 && yy < H && xx < W && mask[yy * W + xx]) { hit = 1; break; } }
    if (!hit) continue;
    const i = (y * W + x) * 4;
    out[i] = paper[0]; out[i + 1] = paper[1]; out[i + 2] = paper[2];
  }
  return { data: out, width: W, height: H };
}
