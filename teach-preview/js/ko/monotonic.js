// Monotonicity · Knowledge Object.
//
// The object is a function f on a domain. Its representations share the same numbers:
//   graph    y = f(x) with an observer P that can be walked along the curve
//   trend    the curve coloured by where it rises / falls (judged by comparing values, no derivative)
//   pair     two inputs x₁ < x₂ in an interval I and the comparison f(x₁) ? f(x₂)
//   map      every pair at once: the triangle {x₁ < x₂} ⊂ I×I coloured by the sign of f(x₂) − f(x₁).
//            "f is increasing on I" ⇔ the whole triangle is one colour. A counter-example is one cell.
//            The map is drawn from finitely many samples: it is a visualisation, never a proof. Every verdict
//            shown in words comes from judge() in monotonic-exact.js (closed-form reasoning per family).
// Pointing at a cell of the map moves x₁, x₂ on the graph; moving x₁, x₂ moves the cell.

import { SEM, makePlate, paperTexture, font, line, arrow, lerp, clamp, smooth } from '../core/plate.js';
import { spring } from '../core/clock.js';
import { judge as judgeExact } from './monotonic-exact.js';
// the UI never throws on a degenerate interval (lo ≥ hi can only come from a hand-written state)
const judge = (s) => (s.lo < s.hi ? judgeExact(s) : { verdict: '区间为空', strict: false, pieces: [], reason: '区间左端不小于右端。' });

export const meta = { id: 'monotonic', title: '函数的单调性', representations: ['graph', 'trend', 'pair', 'map'] };

// semantic colours for this subject (shared with the CSS legend)
export const MC = { input: SEM.x, output: SEM.t, up: '#2f7a58', down: '#b8462b', flat: '#7d8b93' };

export const FUNCS = {
  quad: { label: 'a(x − h)² + k', f: (x, p) => p.a * (x - p.hh) * (x - p.hh) + p.k, tex: (p) => `${coef(p.a)}${Math.abs(p.hh) < 1e-9 ? 'x²' : `(x ${sgn(-p.hh)})²`}${Math.abs(p.k) < 1e-9 ? '' : ` ${sgn(p.k)}`}` },
  inv: { label: '1 / x', f: (x) => (Math.abs(x) < 1e-9 ? NaN : 1 / x), hole: 0, tex: () => '1/x' },
  cube: { label: 'x³ / 4', f: (x) => (x * x * x) / 4, tex: () => 'x³/4' },
  abs: { label: '|x − 1|', f: (x) => Math.abs(x - 1), tex: () => '|x − 1|' },
  lin: { label: 'kx + 1', f: (x, p) => p.kk * x + 1, tex: (p) => (Math.abs(p.kk) < 1e-9 ? '1' : `${coef(p.kk)}x + 1`) },
  wave: { label: 'x − 0.9 sin 2x（选学）', f: (x) => x - Math.sin(2 * x) * 0.9, tex: () => 'x − 0.9 sin 2x' },
};
function coef(a) { return Math.abs(a - 1) < 1e-9 ? '' : Math.abs(a + 1) < 1e-9 ? '−' : (+a.toFixed(2)).toString().replace('-', '−'); }
function sgn(v) { v = +v.toFixed(2); return v >= 0 ? `+ ${v}` : `− ${-v}`; }

export function defaultState(o = {}) {
  return {
    fn: 'quad', a: 1, hh: 1, k: -1, kk: 0.5,
    lo: -3, hi: 3.5,         // the interval I
    x1: -0.5, x2: 2.2,       // the pair
    px: -2.2,                // observer P
    view: { trend: 0, pair: 0, map: 0, interval: 0 },
    ...o,
  };
}

export const liveMap = {
  a: { get: (s) => s.a, set: (v) => ({ a: Math.abs(v) < 0.05 ? (v < 0 ? -0.05 : 0.05) : v }) },
  hh: { get: (s) => s.hh, set: (v) => ({ hh: v }) },
  k: { get: (s) => s.k, set: (v) => ({ k: v }) },
  kk: { get: (s) => s.kk, set: (v) => ({ kk: v }) },
  fn: { get: (s) => s.fn, set: (v) => ({ fn: v }) },
  x1: { get: (s) => s.x1, set: (v, s) => ({ x1: Math.min(v, s.x2 - 0.05) }) },
  x2: { get: (s) => s.x2, set: (v, s) => ({ x2: Math.max(v, s.x1 + 0.05) }) },
  lo: { get: (s) => s.lo, set: (v, s) => ({ lo: Math.min(v, s.hi - 0.2) }) },
  hi: { get: (s) => s.hi, set: (v, s) => ({ hi: Math.max(v, s.lo + 0.2) }) },
};

export const recordReady = () => true;
export function recordRow(s) {
  const F = (x) => FUNCS[s.fn].f(x, s);
  const y1 = F(s.x1), y2 = F(s.x2);
  return { fn: FUNCS[s.fn].tex(s), x1: s.x1, x2: s.x2, y1, y2, cmp: !isFinite(y1) || !isFinite(y2) ? '无定义' : y1 < y2 ? 'f(x₁) < f(x₂)' : y1 > y2 ? 'f(x₁) > f(x₂)' : '相等' };
}

// Sampled sign structure of f on [lo,hi] (value comparisons on a 90-point grid). This only feeds the
// picture; it is NOT a judgement — a finite grid can miss a short decreasing piece. Use judge().
export function analyse(s) {
  const F = (x) => FUNCS[s.fn].f(x, s);
  let up = 0, down = 0, undef = 0, total = 0;
  const N = 90;
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
    const x1 = lerp(s.lo, s.hi, i / (N - 1)), x2 = lerp(s.lo, s.hi, j / (N - 1));
    const d = F(x2) - F(x1);
    total++;
    if (!isFinite(d)) undef++; else if (d > 1e-9) up++; else if (d < -1e-9) down++;
  }
  return { up, down, undef, total, sampled: true };
}

export function mount(host, store, { skin = 'plate', interactive = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'ko-canvas';
  canvas.setAttribute('role', 'img');
  host.appendChild(canvas);
  let ready = false;
  const plate = makePlate(canvas, () => ready && draw());
  const ctx = plate.ctx;
  const V = {};
  ['trend', 'pair', 'map', 'interval'].forEach((k) => (V[k] = spring(store.get().view[k] || 0, { stiffness: 90, damping: 19, onChange: () => draw() })));
  let drag = null, hoverCell = null;

  const F = (x) => { const s = store.get(); return FUNCS[s.fn].f(x, s); };

  function layout() {
    const w = plate.w, h = plate.h, m = V.map.value;
    const side = w > h * 1.2; // side-by-side when wide, stacked when tall
    const pad = Math.max(26, Math.min(w, h) * 0.06);
    let G, M;
    if (side) {
      const split = lerp(w - pad, w * 0.58, smooth(m));
      G = { x: pad + 18, y: pad, w: split - pad - 30, h: h - pad * 2 - 16 };
      const ms = Math.min(w - split - pad - 10, h - pad * 2 - 40);
      M = { x: split + 24, y: pad + 26, s: Math.max(0, ms) };
    } else {
      const split = lerp(h - pad, h * 0.56, smooth(m));
      G = { x: pad + 18, y: pad, w: w - pad * 2 - 18, h: split - pad - 22 };
      const ms = Math.min(w - pad * 2 - 30, h - split - pad - 34);
      M = { x: (w - ms) / 2 + 10, y: split + 28, s: Math.max(0, ms) };
    }
    // world window
    const s = store.get();
    const X0 = -4, X1 = 4;
    let Y0 = Infinity, Y1 = -Infinity;
    for (let i = 0; i <= 160; i++) { const y = F(lerp(X0, X1, i / 160)); if (isFinite(y) && Math.abs(y) < 50) { Y0 = Math.min(Y0, y); Y1 = Math.max(Y1, y); } }
    Y0 = clamp(Y0, -6, 0) - 0.6; Y1 = clamp(Y1, 0, 7) + 0.6;
    // equal unit lengths on both axes where possible (the shape of the graph is part of the knowledge)
    const ux = G.w / (X1 - X0), uy = G.h / (Y1 - Y0);
    const u = Math.min(ux, uy * 1.6);
    const sx = (x) => G.x + G.w / 2 + x * u, sy = (y) => G.y + G.h / 2 - (y - (Y0 + Y1) / 2) * Math.min(uy, u);
    const ix = (px) => (px - G.x - G.w / 2) / u;
    return { w, h, G, M, sx, sy, ix, X0: ix(G.x), X1: ix(G.x + G.w), Y0, Y1, side };
  }

  function draw() {
    if (!ready || !plate.w) return;
    const s = store.get();
    const L = layout();
    const v = { trend: V.trend.value, pair: V.pair.value, map: V.map.value, interval: V.interval.value };
    ctx.clearRect(0, 0, L.w, L.h);
    ctx.drawImage(paperTexture(Math.ceil(L.w), Math.ceil(L.h), SEM.paper), 0, 0, L.w, L.h);
    axes(L, s);
    ctx.save();
    ctx.beginPath(); ctx.rect(L.G.x - 6, L.G.y - 6, L.G.w + 20, L.G.h + 12); ctx.clip();
    if (v.interval > 0.01) interval(L, s, v);
    curve(L, s, v);
    if (v.pair < 0.5) observer(L, s, v);
    if (v.pair > 0.01) pair(L, s, v);
    ctx.restore();
    if (v.map > 0.02 && L.M.s > 40) pairMap(L, s, v);
    formula(L, s);
    canvas.setAttribute('aria-label', `f(x) = ${FUNCS[s.fn].tex(s)}。判定：${judge(s).reason}（数对图为取样示意，不是证明）`);
  }
  plate.redraw = draw;

  function axes(L, s) {
    const { G, sx, sy } = L;
    ctx.save();
    ctx.strokeStyle = 'rgba(44,95,141,.07)'; ctx.lineWidth = 1;
    for (let x = Math.ceil(L.X0); x <= L.X1; x++) line(ctx, sx(x), G.y, sx(x), G.y + G.h);
    for (let y = Math.ceil(L.Y0); y <= L.Y1; y++) line(ctx, G.x, sy(y), G.x + G.w, sy(y));
    ctx.strokeStyle = SEM.ink; ctx.fillStyle = SEM.ink; ctx.lineWidth = 1.3;
    arrow(ctx, G.x, sy(0), G.x + G.w + 10, sy(0), 7);
    arrow(ctx, sx(0), G.y + G.h, sx(0), G.y - 8, 7);
    ctx.font = font(12, { family: 'sans' }); ctx.fillStyle = SEM.graphite; ctx.textAlign = 'center';
    for (let x = Math.ceil(L.X0); x <= Math.floor(L.X1); x++) if (x) { line(ctx, sx(x), sy(0) - 3, sx(x), sy(0) + 3); ctx.fillText(x, sx(x), sy(0) + 16); }
    ctx.textAlign = 'right';
    for (let y = Math.ceil(L.Y0); y <= Math.floor(L.Y1); y++) if (y) { line(ctx, sx(0) - 3, sy(y), sx(0) + 3, sy(y)); ctx.fillText(y, sx(0) - 7, sy(y) + 4); }
    ctx.font = font(16, { family: 'math', italic: true }); ctx.fillStyle = MC.input; ctx.textAlign = 'left';
    ctx.fillText('x', G.x + G.w + 4, sy(0) - 8);
    ctx.fillStyle = MC.output; ctx.fillText('y', sx(0) + 8, G.y - 2);
    ctx.restore();
  }

  function interval(L, s, v) {
    const { G, sx, sy } = L;
    ctx.save();
    ctx.globalAlpha = v.interval;
    ctx.fillStyle = 'rgba(154,114,48,.07)';
    ctx.fillRect(sx(s.lo), G.y, sx(s.hi) - sx(s.lo), G.h);
    ctx.strokeStyle = SEM.t; ctx.lineWidth = 3;
    line(ctx, sx(s.lo), sy(0), sx(s.hi), sy(0));
    [s.lo, s.hi].forEach((x, i) => {
      ctx.fillStyle = SEM.paper; ctx.strokeStyle = SEM.t; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx(x), sy(0) - 9); ctx.lineTo(sx(x) + (i ? 6 : -6), sy(0)); ctx.lineTo(sx(x), sy(0) + 9); ctx.closePath(); ctx.fill(); ctx.stroke();
    });
    ctx.font = font(14, { family: 'serif', weight: 600 }); ctx.fillStyle = SEM.t; ctx.textAlign = 'center';
    ctx.textAlign = 'left'; halo(`区间 I = [${s.lo.toFixed(1)}, ${s.hi.toFixed(1)}]`, G.x + 10, G.y + 20);
    ctx.restore();
  }

  // the curve, drawn as many short pieces; with "trend" on, each piece is coloured by
  // comparing f at its two ends — the same comparison the definition uses
  function curve(L, s, v) {
    const { sx, sy } = L;
    const N = 420;
    ctx.save();
    ctx.lineCap = 'round';
    let prev = null;
    for (let i = 0; i <= N; i++) {
      const x = lerp(L.X0, L.X1, i / N), y = F(x);
      const ok = isFinite(y) && y > L.Y0 - 3 && y < L.Y1 + 3;
      if (prev && ok && prev.ok && !(FUNCS[s.fn].hole === 0 && prev.x < 0 && x >= 0)) {
        const d = y - prev.y;
        const tc = Math.abs(d) < 1e-6 ? MC.flat : d > 0 ? MC.up : MC.down;
        ctx.strokeStyle = v.trend > 0.5 ? tc : SEM.ink;
        ctx.globalAlpha = 1;
        ctx.lineWidth = lerp(2, 3.2, v.trend);
        line(ctx, sx(prev.x), sy(prev.y), sx(x), sy(y));
      }
      prev = { x, y, ok };
    }
    // trend labels: maximal runs of rising/falling inside the window
    if (v.trend > 0.5) {
      const runs = [];
      let cur = null;
      for (let i = 1; i <= 240; i++) {
        const xa = lerp(L.X0, L.X1, (i - 1) / 240), xb = lerp(L.X0, L.X1, i / 240);
        const d = F(xb) - F(xa);
        const k = !isFinite(d) ? 'gap' : d > 1e-7 ? 'up' : d < -1e-7 ? 'down' : 'flat';
        if (!cur || cur.k !== k) { cur && runs.push(cur); cur = { k, a: xa, b: xb }; } else cur.b = xb;
      }
      cur && runs.push(cur);
      ctx.globalAlpha = (v.trend - 0.5) * 2;
      ctx.font = font(13, { family: 'sans', weight: 600 });
      runs.filter((r) => (r.k === 'up' || r.k === 'down') && sx(r.b) - sx(r.a) > 60).forEach((r) => {
        const xm = (r.a + r.b) / 2, ym = F(xm);
        if (!isFinite(ym)) return;
        ctx.fillStyle = r.k === 'up' ? MC.up : MC.down;
        ctx.textAlign = 'center';
        const off = r.k === 'up' ? -16 : -16;
        ctx.fillText(r.k === 'up' ? '↗ 上升' : '↘ 下降', clamp(sx(xm), L.G.x + 30, L.G.x + L.G.w - 30), clamp(sy(ym) + off, L.G.y + 14, L.G.y + L.G.h - 8));
      });
    }
    ctx.restore();
  }

  function observer(L, s, v) {
    const { sx, sy } = L;
    const y = F(s.px);
    if (!isFinite(y)) return;
    ctx.save();
    // projections: P's input on the x axis (blue), its output on the y axis (brass)
    ctx.setLineDash([3, 4]); ctx.lineWidth = 1;
    ctx.strokeStyle = MC.input; line(ctx, sx(s.px), sy(y), sx(s.px), sy(0));
    ctx.strokeStyle = MC.output; line(ctx, sx(s.px), sy(y), sx(0), sy(y));
    ctx.setLineDash([]);
    // a small step to the right: does the value go up or down?
    const dx = 0.35, y2 = F(s.px + dx);
    if (isFinite(y2) && v.pair < 0.5) {
      const up = y2 > y;
      ctx.strokeStyle = up ? MC.up : MC.down; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 2;
      arrow(ctx, sx(s.px), sy(y), sx(s.px + dx), sy(y2), 7);
      ctx.font = font(12, { family: 'sans' }); ctx.textAlign = 'left';
      halo(up ? '向右一步，值变大' : '向右一步，值变小', sx(s.px + dx) + 8, sy(y2) + (up ? -6 : 14));
    }
    ctx.fillStyle = SEM.paper; ctx.strokeStyle = SEM.ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx(s.px), sy(y), 7, 0, 7); ctx.fill(); ctx.stroke();
    ctx.font = font(15, { family: 'math', italic: true, weight: 600 }); ctx.fillStyle = SEM.ink; ctx.textAlign = 'right';
    ctx.fillText('P', sx(s.px) - 10, sy(y) - 10);
    ctx.font = font(12, { family: 'sans' }); ctx.fillStyle = MC.input; ctx.textAlign = 'center';
    ctx.fillText(s.px.toFixed(2), sx(s.px), sy(0) + (sy(y) > sy(0) ? -8 : 30));
    ctx.fillStyle = MC.output; ctx.textAlign = 'right'; ctx.fillText(y.toFixed(2), sx(0) - 8, sy(y) - 6);
    ctx.restore();
  }

  function pair(L, s, v) {
    const { sx, sy } = L;
    const y1 = F(s.x1), y2 = F(s.x2);
    ctx.save(); ctx.globalAlpha = v.pair;
    const ok = isFinite(y1) && isFinite(y2);
    const col = !ok ? MC.flat : y2 > y1 ? MC.up : y2 < y1 ? MC.down : MC.flat;
    [[s.x1, y1, '₁'], [s.x2, y2, '₂']].forEach(([x, y, sub]) => {
      if (!isFinite(y)) return;
      ctx.strokeStyle = MC.input; ctx.lineWidth = 1.2; line(ctx, sx(x), sy(0), sx(x), sy(y));
      // output as a bar on the y axis side: compare heights directly
      ctx.strokeStyle = MC.output; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); line(ctx, sx(x), sy(y), sx(0), sy(y)); ctx.setLineDash([]);
      ctx.fillStyle = SEM.ink; ctx.beginPath(); ctx.arc(sx(x), sy(y), 5, 0, 7); ctx.fill();
      // handle on the x axis
      ctx.fillStyle = MC.input; ctx.beginPath(); ctx.arc(sx(x), sy(0), 6.5, 0, 7); ctx.fill();
      ctx.font = font(15, { family: 'math', italic: true, weight: 600 }); ctx.textAlign = 'center';
      ctx.fillText(`x${sub}`, sx(x), sy(0) + (y >= 0 ? 24 : -14));
    });
    if (ok) {
      ctx.strokeStyle = col; ctx.lineWidth = 2.6;
      line(ctx, sx(s.x1), sy(y1), sx(s.x2), sy(y2));
      // the verdict, in words and symbols
      ctx.font = font(15, { family: 'serif', weight: 600 }); ctx.fillStyle = col; ctx.textAlign = 'left';
      const txt = y1 < y2 ? 'f(x₁) < f(x₂)' : y1 > y2 ? 'f(x₁) > f(x₂)' : 'f(x₁) = f(x₂)';
      halo(`x₁ < x₂，${txt}`, L.G.x + 10, L.G.y + 42);
    }
    ctx.restore();
  }

  // every pair at once
  let mapCache = { key: '', img: null };
  function pairMap(L, s, v) {
    const { M } = L;
    const n = Math.max(40, Math.min(120, Math.floor(M.s / 3)));
    const key = [s.fn, s.a, s.hh, s.k, s.kk, s.lo, s.hi, n, M.s].join('|');
    if (mapCache.key !== key) {
      const c = document.createElement('canvas'); c.width = n; c.height = n;
      const g = c.getContext('2d'); const img = g.createImageData(n, n);
      const up = [47, 122, 88], dn = [184, 70, 43], fl = [125, 139, 147];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const o = (j * n + i) * 4;
        // i → x1 (left→right), j → x2 (bottom→top); only x1 < x2 (upper-left triangle)
        const x1 = lerp(s.lo, s.hi, (i + 0.5) / n), x2 = lerp(s.lo, s.hi, 1 - (j + 0.5) / n);
        if (x1 >= x2) { img.data[o + 3] = 0; continue; }
        const d = F(x2) - F(x1);
        const col = !isFinite(d) ? [230, 226, 214] : d > 1e-9 ? up : d < -1e-9 ? dn : fl;
        img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = isFinite(d) ? 200 : 255;
      }
      g.putImageData(img, 0, 0);
      mapCache = { key, img: c };
    }
    ctx.save();
    ctx.globalAlpha = smooth(v.map);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mapCache.img, M.x, M.y, M.s, M.s);
    ctx.strokeStyle = SEM.ink; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(M.x, M.y); ctx.lineTo(M.x, M.y + M.s); ctx.lineTo(M.x + M.s, M.y + M.s); ctx.stroke();
    ctx.setLineDash([3, 3]); line(ctx, M.x, M.y + M.s, M.x + M.s, M.y); ctx.setLineDash([]);
    ctx.font = font(12, { family: 'sans' }); ctx.fillStyle = MC.input; ctx.textAlign = 'center';
    ctx.fillText('x₁ →', M.x + M.s / 2, M.y + M.s + 18);
    ctx.save(); ctx.translate(M.x - 12, M.y + M.s / 2); ctx.rotate(-Math.PI / 2); ctx.fillText('x₂ →', 0, 0); ctx.restore();
    ctx.fillStyle = SEM.graphite; ctx.textAlign = 'left';
    ctx.fillText(`${s.lo.toFixed(1)}`, M.x, M.y + M.s + 32);
    ctx.textAlign = 'right'; ctx.fillText(`${s.hi.toFixed(1)}`, M.x + M.s, M.y + M.s + 32);
    // title + verdict
    // the verdict comes from the closed-form judgement, not from the coloured samples
    const jd = judge(s);
    ctx.textAlign = 'left'; ctx.font = font(13, { family: 'serif', weight: 600 }); ctx.fillStyle = SEM.ink;
    ctx.fillText('区间 I 中所有满足 x₁ < x₂ 的数对', M.x, M.y - 10);
    ctx.textAlign = 'right';
    ctx.font = font(12, { family: 'sans' }); ctx.fillStyle = SEM.graphite;
    ctx.fillText('数对图：取样示意，不是证明', M.x + M.s, M.y + M.s - 28);
    ctx.font = font(13, { family: 'sans', weight: 600 });
    ctx.fillStyle = jd.verdict === '严格递增' ? MC.up : jd.verdict === '严格递减' ? MC.down : SEM.ink;
    const vt = { 区间含无定义点: 'I 含无定义点 0', 常函数: '常函数，不是严格单调', 区间为空: '区间为空' }[jd.verdict] || `在 I 上${jd.verdict}`;
    ctx.fillText(`按表达式判定：${vt}`, M.x + M.s, M.y + M.s - 8);
    // the current pair as a cell, connected to its chord
    const cx = M.x + ((s.x1 - s.lo) / (s.hi - s.lo)) * M.s, cy = M.y + (1 - (s.x2 - s.lo) / (s.hi - s.lo)) * M.s;
    if (s.x1 >= s.lo && s.x2 <= s.hi) {
      ctx.strokeStyle = SEM.ink; ctx.lineWidth = 2; ctx.fillStyle = SEM.paper;
      ctx.beginPath(); ctx.arc(cx, cy, 6, 0, 7); ctx.fill(); ctx.stroke();
      if (v.pair > 0.5) {
        const y1 = F(s.x1), y2 = F(s.x2);
        if (isFinite(y1) && isFinite(y2)) {
          const mx = (L.sx(s.x1) + L.sx(s.x2)) / 2, my = (L.sy(y1) + L.sy(y2)) / 2;
          ctx.strokeStyle = 'rgba(29,36,34,.28)'; ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
          line(ctx, mx, my, cx, cy); ctx.setLineDash([]);
        }
      }
    }
    ctx.restore();
  }

  // labels sit on a paper halo so a curve or grid line passing beneath never makes them unreadable
  function halo(t, x, y) { ctx.save(); ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = SEM.paper; ctx.strokeText(t, x, y); ctx.restore(); ctx.fillText(t, x, y); }
  function formula(L, s) {
    ctx.save();
    ctx.font = font(18, { family: 'math', italic: true, weight: 500 }); ctx.fillStyle = SEM.ink; ctx.textAlign = 'right';
    halo(`f(x) = ${FUNCS[s.fn].tex(s)}`, L.G.x + L.G.w - 8, L.G.y + 20);
    ctx.restore();
  }

  // ---------------- pointer
  function hit(e) {
    const r = canvas.getBoundingClientRect(); const zf = plate.zoom || 1;
    const px = (e.clientX - r.left) / zf, py = (e.clientY - r.top) / zf;
    const s = store.get(), L = layout(), v = V;
    const M = L.M;
    if (v.map.value > 0.5 && px >= M.x && px <= M.x + M.s && py >= M.y && py <= M.y + M.s) return { kind: 'map', px, py, L };
    if (v.interval.value > 0.5) for (const k of ['lo', 'hi']) if (Math.hypot(px - L.sx(s[k]), py - L.sy(0)) < 14) return { kind: k, L };
    if (v.pair.value > 0.5) {
      for (const k of ['x1', 'x2']) {
        const y = F(s[k]);
        if (Math.abs(px - L.sx(s[k])) < 13 && (Math.abs(py - L.sy(0)) < 16 || (isFinite(y) && Math.abs(py - L.sy(y)) < 14))) return { kind: k, L };
      }
    }
    if (px > L.G.x && px < L.G.x + L.G.w && py > L.G.y - 10 && py < L.G.y + L.G.h + 10) return { kind: 'px', L };
    return null;
  }
  function apply(hv, e) {
    const r = canvas.getBoundingClientRect(); const zf = plate.zoom || 1;
    const px = (e.clientX - r.left) / zf, py = (e.clientY - r.top) / zf;
    const s = store.get(); const L = layout();
    const x = Math.round(L.ix(px) * 20) / 20;
    if (hv.kind === 'map') {
      const M = L.M;
      let x1 = lerp(s.lo, s.hi, clamp((px - M.x) / M.s, 0, 1)), x2 = lerp(s.lo, s.hi, clamp(1 - (py - M.y) / M.s, 0, 1));
      if (x1 >= x2) { const m = (x1 + x2) / 2; x1 = m - 0.03; x2 = m + 0.03; }
      store.set({ x1: +x1.toFixed(2), x2: +x2.toFixed(2), view: { ...s.view, pair: 1 } });
    } else if (hv.kind === 'px') store.set({ px: clamp(x, L.X0 + 0.05, L.X1 - 0.05) });
    else store.set(liveMap[hv.kind].set(clamp(x, -4, 4), s));
  }
  if (interactive) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => { const hv = hit(e); if (!hv) return; e.preventDefault(); canvas.setPointerCapture(e.pointerId); drag = hv; apply(hv, e); });
    canvas.addEventListener('pointermove', (e) => {
      if (drag) return apply(drag, e);
      const hv = hit(e);
      canvas.style.cursor = !hv ? 'default' : hv.kind === 'map' ? 'crosshair' : 'ew-resize';
    });
    const end = () => (drag = null);
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  }

  const unsub = store.subscribe((s, ch) => { if (ch.includes('view')) Object.keys(V).forEach((k) => V[k].to(s.view[k] || 0)); draw(); });
  ready = true;
  Object.keys(V).forEach((k) => V[k].set(store.get().view[k] || 0));
  draw();
  return {
    canvas, draw,
    resize: () => { plate.fit(); draw(); },
    dispose() { unsub(); plate.dispose(); canvas.remove(); },
  };
}

export function readouts(s) {
  const f = (x) => FUNCS[s.fn].f(x, s);
  const y1 = f(s.x1), y2 = f(s.x2);
  return [['x', `x₁ = ${s.x1.toFixed(2)}`, ''], ['x', `x₂ = ${s.x2.toFixed(2)}`, ''], ['t', `f(x₁) = ${isFinite(y1) ? y1.toFixed(2) : '无'}`, ''], ['t', `f(x₂) = ${isFinite(y2) ? y2.toFixed(2) : '无'}`, '']];
}
