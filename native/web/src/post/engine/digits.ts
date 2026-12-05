// @ts-nocheck
// HAIZ 时数字: polyline digits on a 6×10 grid (from the 下文 research kit, kit.js).
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export function spring(t, { stiffness = 180, damping = 16, mass = 1 } = {}) {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  if (zeta < 1) { const wd = w0 * Math.sqrt(1 - zeta * zeta); return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t)); }
  return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
}
// ───────── 时数字 ─────────
// 6×10 网格上的折线数字。切角而非圆角；笔画粗细跟随“字重态”。
export const DIGITS = {
  0: [[1.3, 0], [4.7, 0], [6, 1.3], [6, 8.7], [4.7, 10], [1.3, 10], [0, 8.7], [0, 1.3], [1.3, 0]],
  1: [[1.2, 2.2], [3.6, 0], [3.6, 10]],
  2: [[0, 1.6], [1.4, 0], [4.6, 0], [6, 1.4], [6, 3.6], [0, 10], [6.2, 10]],
  3: [[0.2, 0], [6, 0], [2.6, 4.3], [4.7, 4.3], [6, 5.6], [6, 8.7], [4.7, 10], [1.3, 10], [0, 8.6]],
  4: [[4.6, 10], [4.6, 0], [0, 7], [6.2, 7]],
  5: [[5.8, 0], [0.7, 0], [0.3, 4.6], [4.7, 4.3], [6, 5.6], [6, 8.7], [4.7, 10], [1.3, 10], [0, 8.6]],
  6: [[5.2, 0], [1.4, 4.4], [0, 6.4], [0, 8.7], [1.3, 10], [4.7, 10], [6, 8.7], [6, 6.3], [4.7, 5], [1.3, 5], [0.3, 6.1]],
  7: [[0, 0], [6, 0], [2, 10]],
  8: [[1.4, 4.7], [0.5, 3.8], [0.5, 1.1], [1.6, 0], [4.4, 0], [5.5, 1.1], [5.5, 3.8], [4.6, 4.7], [1.3, 5.2], [0, 6.5], [0, 8.7], [1.3, 10], [4.7, 10], [6, 8.7], [6, 6.5], [4.7, 5.2], [1.4, 4.7]],
  9: [[0.8, 10], [4.6, 5.6], [6, 3.6], [6, 1.3], [4.7, 0], [1.3, 0], [0, 1.3], [0, 3.7], [1.3, 5], [4.7, 5], [5.7, 3.9]],
};
function resample(pts, n) {
  const seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(d); total += d;
  }
  const out = [];
  for (let k = 0; k < n; k++) {
    let target = (total * k) / (n - 1), i = 0;
    while (i < seg.length - 1 && target > seg[i]) target -= seg[i++];
    const t = seg[i] ? target / seg[i] : 0;
    out.push([lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t)]);
  }
  return out;
}
const N = 64;
const DIGIT_PTS = Object.fromEntries(Object.entries(DIGITS).map(([k, v]) => [k, resample(v, N)]));
// 数字 a→b 形变到 t 的路径。中途略“收拢”（预），然后展开（动），末端用弹簧落定（续）。
export function digitPath(a, b, t = 1, { x = 0, y = 0, s = 10 } = {}) {
  const A = DIGIT_PTS[a] ?? DIGIT_PTS[0], B = DIGIT_PTS[b] ?? DIGIT_PTS[0];
  const k = t >= 1 ? 1 : spring(t * 0.69, { stiffness: 230, damping: 17 });
  const pinch = Math.sin(clamp(t * 1.4) * Math.PI) * 0.12;
  let d = "";
  for (let i = 0; i < N; i++) {
    let px = lerp(A[i][0], B[i][0], k), py = lerp(A[i][1], B[i][1], k);
    px = lerp(px, 3, pinch); py = lerp(py, 5, pinch);
    d += (i ? "L" : "M") + (x + (px * s) / 10).toFixed(2) + "," + (y + (py * s) / 10).toFixed(2);
  }
  return d;
}
