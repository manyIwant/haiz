// Contour lines & landforms · the model (pure functions, no DOM; tested by teach/tools/verify-terrain.mjs).
//
// One invented hill country, 10 km × 10 km, elevations about 120–880 m. It is designed, not measured, so that
// every landform the textbook names appears once and can be checked numerically:
//   山峰 peak (local maximum) · 鞍部 saddle (Hessian with one positive and one negative eigenvalue, zero gradient)
//   山脊 ridge · 山谷 valley (contours bend toward lower / higher ground) · 陡坡 / 缓坡 steep / gentle slopes
//   陡崖 is deliberately absent (overlapping contours would mislead in a smooth model).
// Coordinates: u, v ∈ [0, 1], u to the east, v to the SOUTH (map orientation, north at the top).

export const SIZE_KM = 10;
export const INTERVAL = 100;            // contour interval, m
export const ZMIN = 100, ZMAX = 900;

const g2 = (u, v, cu, cv, su, sv) => Math.exp(-(((u - cu) / su) ** 2 + ((v - cv) / sv) ** 2) / 2);
// an elongated bump along a segment (ridge) or trough (valley)
function along(u, v, a, b, w) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  const t = Math.max(0, Math.min(1, ((u - a[0]) * dx + (v - a[1]) * dy) / L2));
  const px = a[0] + dx * t, py = a[1] + dy * t;
  return { d2: ((u - px) ** 2 + (v - py) ** 2) / (w * w), t };
}

export const FEATURES = {
  peakA: [0.36, 0.40],
  peakB: [0.72, 0.30],
};

/** elevation in metres at (u, v) */
export function height(u, v) {
  // main peak A: gentle to the west, steep to the east (asymmetric spread)
  const sA = 0.095 + 0.095 / (1 + Math.exp((u - FEATURES.peakA[0]) / 0.035)); // smooth: no kink at the summit
  let z = 160 + 40 * (1 - v);                                   // the plain rises gently to the north
  z += 500 * g2(u, v, FEATURES.peakA[0], FEATURES.peakA[1], sA, 0.13);
  z += 470 * g2(u, v, FEATURES.peakB[0], FEATURES.peakB[1], 0.085, 0.09);
  // a ridge running south-west from A
  { const r = along(u, v, [0.33, 0.45], [0.16, 0.80], 0.055); z += 240 * Math.exp(-r.d2 / 2) * (1 - 0.65 * r.t); }
  // a spur running south from B
  { const r = along(u, v, [0.73, 0.36], [0.80, 0.70], 0.05); z += 170 * Math.exp(-r.d2 / 2) * (1 - 0.7 * r.t); }
  // a valley between them, cut by a stream flowing south-east
  { const r = along(u, v, [0.56, 0.42], [0.62, 0.98], 0.045); z -= 110 * Math.exp(-r.d2 / 2) * (0.35 + 0.65 * r.t); }
  return z;
}

export function grad(u, v, h = 1e-3) {
  return [(height(u + h, v) - height(u - h, v)) / (2 * h), (height(u, v + h) - height(u, v - h)) / (2 * h)];
}
export function hessian(u, v, h = 2e-3) {
  const f = height;
  const fuu = (f(u + h, v) - 2 * f(u, v) + f(u - h, v)) / (h * h);
  const fvv = (f(u, v + h) - 2 * f(u, v) + f(u, v - h)) / (h * h);
  const fuv = (f(u + h, v + h) - f(u + h, v - h) - f(u - h, v + h) + f(u - h, v - h)) / (4 * h * h);
  return [fuu, fuv, fvv];
}

/** slope angle in degrees (true scale: 1 unit = 10 km) */
export function slopeDeg(u, v) {
  const [gu, gv] = grad(u, v); const per = Math.hypot(gu, gv) / (SIZE_KM * 1000);
  return (Math.atan(per) * 180) / Math.PI;
}

// Newton's method on the gradient: critical points of the field
function critical(u, v) {
  for (let i = 0; i < 40; i++) {
    const [gu, gv] = grad(u, v), [a, b, c] = hessian(u, v), det = a * c - b * b;
    if (Math.abs(det) < 1e-9) break;
    const du = (c * gu - b * gv) / det, dv = (a * gv - b * gu) / det;
    const st = Math.hypot(du, dv), k = st > 0.02 ? 0.02 / st : 1; // damped steps: stay on the feature
    u -= du * k; v -= dv * k;
    if (st < 1e-7) break;
  }
  return [u, v];
}

let _marks = null;
/** named points on the map, computed from the field itself (never typed in by hand) */
export function landmarks() {
  if (_marks) return _marks;
  const A = critical(...FEATURES.peakA), B = critical(...FEATURES.peakB);
  const S = critical((A[0] + B[0]) / 2, (A[1] + B[1]) / 2 - 0.02);
  // ridge: a point on the SW ridge crest; valley: a point on the stream line
  const ridge = crest([0.24, 0.62], [0.35, 0.17], +1);
  const valley = crest([0.59, 0.68], [0.2, -0.04], -1);
  // steep and gentle: east and west flanks of A at the same elevation band (~450 m)
  const at = (dir) => { let u = A[0]; while (height(u, A[1]) > 450 && u > 0.02 && u < 0.98) u += dir * 0.002; return [u, A[1]]; };
  _marks = { peakA: A, peakB: B, saddle: S, ridge, valley, steep: at(+1), gentle: at(-1) };
  return _marks;
}
// walk across a ridge / valley line and take the highest / lowest point
function crest(p, n, sign) {
  const L = Math.hypot(n[0], n[1]), nx = n[0] / L, ny = n[1] / L;
  let best = p, bz = -Infinity;
  for (let s = -0.08; s <= 0.08; s += 0.001) {
    const q = [p[0] + nx * s, p[1] + ny * s], z = sign * height(q[0], q[1]);
    if (z > bz) { bz = z; best = q; }
  }
  return best;
}

/** a grid of elevations (n × n samples, row-major, v down) */
export function grid(n) {
  const z = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) z[j * n + i] = height(i / (n - 1), j / (n - 1));
  return z;
}

/**
 * Marching squares: for each level, the contour as joined polylines in (u, v).
 * Saddle cells are resolved by the cell-centre value (the usual asymptotic-decider shortcut).
 */
export function contours(n = 129, levels = null) {
  const Z = grid(n);
  const lv = levels || []; if (!levels) for (let L = ZMIN + INTERVAL; L < ZMAX; L += INTERVAL) lv.push(L);
  const out = [];
  for (const L of lv) {
    const segs = [];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = Z[j * n + i], b = Z[j * n + i + 1], c = Z[(j + 1) * n + i + 1], d = Z[(j + 1) * n + i];
      const k = (a > L) | ((b > L) << 1) | ((c > L) << 2) | ((d > L) << 3);
      if (k === 0 || k === 15) continue;
      const u0 = i / (n - 1), v0 = j / (n - 1), s = 1 / (n - 1);
      const e = {
        t: [u0 + s * (L - a) / (b - a), v0], r: [u0 + s, v0 + s * (L - b) / (c - b)],
        b: [u0 + s * (L - d) / (c - d), v0 + s], l: [u0, v0 + s * (L - a) / (d - a)],
      };
      const centre = (a + b + c + d) / 4 > L;
      const T = { 1: ['l', 't'], 2: ['t', 'r'], 3: ['l', 'r'], 4: ['r', 'b'], 6: ['t', 'b'], 7: ['l', 'b'], 8: ['b', 'l'], 9: ['b', 't'], 11: ['b', 'r'], 12: ['r', 'l'], 13: ['r', 't'], 14: ['t', 'l'] };
      if (k === 5) { if (centre) segs.push([e.l, e.b], [e.t, e.r]); else segs.push([e.l, e.t], [e.r, e.b]); continue; }
      if (k === 10) { if (centre) segs.push([e.t, e.l], [e.b, e.r]); else segs.push([e.t, e.r], [e.b, e.l]); continue; }
      const [p, q] = T[k]; segs.push([e[p], e[q]]);
    }
    out.push({ level: L, lines: join(segs) });
  }
  return out;
}
function join(segs) {
  const key = (p) => `${Math.round(p[0] * 1e6)},${Math.round(p[1] * 1e6)}`;
  const ends = new Map();
  segs.forEach((s, i) => { for (const k of [key(s[0]), key(s[1])]) { if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); } });
  const used = new Uint8Array(segs.length), lines = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1; const line = [segs[i][0], segs[i][1]];
    for (const dir of [1, 0]) {
      for (;;) {
        const tip = dir ? line[line.length - 1] : line[0];
        const cand = (ends.get(key(tip)) || []).find((j) => !used[j]);
        if (cand === undefined) break;
        used[cand] = 1; const s = segs[cand];
        const nxt = key(s[0]) === key(tip) ? s[1] : s[0];
        if (dir) line.push(nxt); else line.unshift(nxt);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** a section along A→B: [{ d (km), z (m), u, v }] */
export function profile(A, B, n = 160) {
  const out = [], L = Math.hypot(B[0] - A[0], B[1] - A[1]) * SIZE_KM;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), u = A[0] + (B[0] - A[0]) * t, v = A[1] + (B[1] - A[1]) * t;
    out.push({ d: L * t, z: height(u, v), u, v });
  }
  return out;
}

/** for the questions: is point P visible from point Q (straight sight line above the ground)? */
export function visible(P, Q, eye = 1.6) {
  const zP = height(...P) + eye, zQ = height(...Q) + eye;
  for (let i = 1; i < 199; i++) {
    const t = i / 199, u = P[0] + (Q[0] - P[0]) * t, v = P[1] + (Q[1] - P[1]) * t;
    if (height(u, v) > zP + (zQ - zP) * t) return false;
  }
  return true;
}

/** how far apart two adjacent contours are at a point, in metres on the ground (denser = steeper) */
export function spacingM(u, v) {
  const [gu, gv] = grad(u, v); const per = Math.hypot(gu, gv) / (SIZE_KM * 1000);
  return per > 1e-9 ? INTERVAL / per : Infinity;
}
