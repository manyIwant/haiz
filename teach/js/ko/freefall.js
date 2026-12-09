// Free fall · Knowledge Object.
//
// One object, many representations, one geometry:
//   space   the body falling beside a real ruler
//   strobe  the same body photographed every Δt (each exposure is a *sample* with an id k)
//   unfold  the samples slide sideways by their own time t_k: the column becomes the x–t graph
//   flip    the graph turns to the usual "x upwards" convention (same samples, same ids)
//   bars    each gap Δx_k between samples stands up as a bar of height Δx_k/Δt: the v–t graph
//   fit     a line through the bar tops; its slope is g
//   tube    the lanes are enclosed in an evacuable glass tube (Newton's tube)
// Every frame is computed from (state, view) only. Nothing is a pre-drawn picture.

import { stateAt, landingTime, strobe, differences, BODIES, terminalV, fitLine } from './freefall-model.js';
import { SEM, makePlate, paperTexture, font, line, arrow, varLabel, lerp, clamp, smooth, seg } from '../core/plate.js';
import { tick, motion, spring } from '../core/clock.js';

export const meta = {
  id: 'freefall',
  title: '自由落体',
  representations: ['space', 'strobe', 'unfold', 'flip', 'bars', 'fit', 'tube'],
  params: {
    h: { label: '下落高度', sym: 'h', unit: 'm', min: 0.5, max: 20, step: 0.1 },
    g: { label: '重力加速度', sym: 'g', unit: 'm/s²', min: 1, max: 10, step: 0.001 },
    air: { label: '空气密度（相对）', sym: 'ρ', unit: '', min: 0, max: 1, step: 0.01 },
    dt: { label: '频闪间隔', sym: 'Δt', unit: 's', options: [0.1, 0.05, 1 / 30] },
  },
};

export const VIEW_KEYS = ['strobe', 'unfold', 'flip', 'bars', 'fit', 'tube', 'ideal', 'labels'];

// ---------------------------------------------------------------- skins
// A skin changes how the same geometry is drawn, never where it is.
export const SKINS = {
  book: {
    name: 'The Living Book',
    paper: '#f3f0e7', ground: null, ink: '#1d2422', soft: 'rgba(29,36,34,.55)', faint: 'rgba(29,36,34,.14)',
    grid: 'rgba(44,95,141,.07)', serif: true, hatch: true, wash: true, hand: true, numerals: 'sans',
    ruler: { face: 'rgba(255,253,246,.0)', edge: '#1d2422' },
  },
  instrument: {
    name: 'The Scientific Instrument',
    paper: '#e9ebe6', ground: '#dfe3dd', ink: '#16201d', soft: 'rgba(22,32,29,.6)', faint: 'rgba(22,32,29,.13)',
    grid: 'rgba(22,32,29,.06)', serif: false, hatch: false, wash: false, hand: false, numerals: 'mono', gates: true, graticule: true,
    ruler: { face: '#f6f4ec', edge: '#4a514d' },
  },
  world: {
    name: 'The World as Textbook',
    paper: '#eef0ea', ground: null, ink: '#18211e', soft: 'rgba(24,33,30,.62)', faint: 'rgba(24,33,30,.14)',
    grid: 'rgba(44,95,141,.06)', serif: true, hatch: false, wash: true, hand: false, numerals: 'sans', scene: true,
    ruler: { face: 'rgba(250,248,240,.85)', edge: '#3b3a33' },
  },
  plate: { // the selected HAIZ Teach direction (see docs/ART-DIRECTION.md)
    name: 'HAIZ Plate',
    paper: '#f3f0e7', ground: null, ink: '#1d2422', soft: 'rgba(29,36,34,.58)', faint: 'rgba(29,36,34,.13)',
    grid: 'rgba(44,95,141,.065)', serif: true, hatch: true, wash: true, hand: true, numerals: 'sans', gates: false, graticule: true,
    ruler: { face: 'rgba(255,253,247,.7)', edge: '#2a302d' },
  },
};

import { PLACES } from './freefall-model.js';

// Aliases used by live words and bench controls: one name in the course, one place in the state.
export const liveMap = {
  lane0: { get: (s) => s.lanes[0], set: (v, s) => ({ lanes: [v, ...s.lanes.slice(1)], t: 0, playing: false }) },
  lane1: { get: (s) => s.lanes[1] || '', set: (v, s) => ({ lanes: [s.lanes[0], v], t: 0, playing: false }) },
  compare: { get: (s) => s.lanes[1] || '', set: (v, s) => ({ lanes: v ? [s.lanes[0], v] : [s.lanes[0]], t: 0, playing: false }) },
  airpct: { get: (s) => Math.round(s.air * 100), set: (v) => ({ air: v / 100, t: 0, playing: false }) },
  air: { get: (s) => s.air, set: (v) => ({ air: v, t: 0, playing: false }) },
  h: { get: (s) => s.h, set: (v) => ({ h: v, t: 0, playing: false }) },
  place: { get: (s) => s.place, set: (v) => ({ place: v, g: PLACES[v].g, t: 0, playing: false, ...(PLACES[v].vacuum ? { air: 0 } : {}) }) },
  g: { get: (s) => s.g, set: (v) => ({ g: v, place: 'custom', t: 0, playing: false }) },
  dt: { get: (s) => s.dt, set: (v) => ({ dt: +v }) },
};

// One row for the bench's record book, taken after a landing.
export function recordRow(s, inst) {
  const T = inst.derived().lanes[0].T; // the measured body, not the comparison
  return { h: s.h, T, g: (2 * s.h) / (T * T), body: s.lanes[0], air: s.air, place: s.place };
}

// The record book's chart: h against t² with a least-squares line through the origin (slope g/2).
export function plotRecord(c, log) {
  const r = c.getBoundingClientRect(); if (!r.width) return '';
  const dpr = Math.min(2, devicePixelRatio || 1); c.width = r.width * dpr; c.height = 150 * dpr;
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, 150);
  const W = r.width, H = 150, L = 34, B = 24;
  g.strokeStyle = SEM.ink; g.lineWidth = 1; g.beginPath(); g.moveTo(L, 8); g.lineTo(L, H - B); g.lineTo(W - 8, H - B); g.stroke();
  g.font = font(11, { family: 'sans' }); g.fillStyle = SEM.t; g.fillText('t² / s²', W - 44, H - 8); g.fillStyle = SEM.x; g.fillText('h / m', L + 4, 14);
  if (!log.length) { g.fillStyle = SEM.graphite; g.fillText('记录几组数据后，这里画出 h–t² 图', L + 10, H / 2); return ''; }
  const xs = log.map((q) => q.T * q.T), ys = log.map((q) => q.h);
  const mx = Math.max(...xs) * 1.1, my = Math.max(...ys) * 1.1;
  const X = (x) => L + (x / mx) * (W - L - 12), Y = (y) => H - B - (y / my) * (H - B - 12);
  g.fillStyle = SEM.a;
  xs.forEach((x, i) => { g.beginPath(); g.arc(X(x), Y(ys[i]), 3.5, 0, 7); g.fill(); });
  if (log.length < 2) return '再记一组，就能拟合直线。';
  const k = xs.reduce((a, x, i) => a + x * ys[i], 0) / xs.reduce((a, x) => a + x * x, 0);
  g.strokeStyle = SEM.a; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(mx), Y(k * mx)); g.stroke(); g.setLineDash([]);
  return `过原点拟合：h = ${k.toFixed(3)} t²　→　<b class="g">g ≈ ${(2 * k).toFixed(3)} m/s²</b>（${log.length} 组）`;
}

// Short live readouts (used by the teacher rail and screen readers)
export function readouts(s, inst) {
  const lane = inst.derived().lanes[0];
  const p = stateAt(Math.min(s.t, lane.T), lane.opts);
  return [['t', s.t.toFixed(2), 's'], ['x', p.x.toFixed(2), 'm'], ['v', p.v.toFixed(2), 'm/s']];
}

export function defaultState(overrides = {}) {
  return {
    h: 1.8, g: 9.786, place: 'haikou', air: 1, dt: 0.05,
    lanes: ['steel'], t: 0, playing: false, rate: 1, ended: false,
    view: { strobe: 0, unfold: 0, flip: 0, bars: 0, fit: 0, tube: 0, ideal: 0, labels: 1 },
    selected: -1,
    ...overrides,
  };
}

// ---------------------------------------------------------------- the object
export function mount(host, store, { skin = 'plate', interactive = true, onEvent } = {}) {
  const S = () => SKINS[typeof skin === 'function' ? skin() : skin] || SKINS.plate;
  const canvas = document.createElement('canvas');
  canvas.className = 'ko-canvas';
  canvas.setAttribute('role', 'img');
  host.appendChild(canvas);
  let ready = false;
  const plate = makePlate(canvas, () => { if (ready) draw(); });
  const ctx = plate.ctx;

  // view parameters animate with springs toward the store's targets, so any change of
  // representation is a continuous deformation of the same samples.
  const V = {};
  VIEW_KEYS.forEach((k) => {
    V[k] = spring(store.get().view[k] || 0, { stiffness: 90, damping: 19, onChange: () => draw() });
  });
  let hover = null; // {kind,...}
  let drag = null;

  // ---------------- derived data (memoised on the inputs that matter)
  let cacheKey = '', D = null;
  function derive(s) {
    const key = [s.h, s.g, s.air, s.dt, s.lanes.join(), s.view.ideal].join('|');
    if (key === cacheKey) return D;
    cacheKey = key;
    const lanes = s.lanes.map((id) => {
      const body = BODIES[id];
      const opts = { g: s.g, body, air: s.air };
      const st = strobe(s.h, s.dt, opts);
      const df = differences(st.pts);
      return { id, body, opts, T: st.T, pts: st.pts, dx: df.dx, ddx: df.ddx, vt: terminalV(body, s.g, s.air) };
    });
    const ideal = { g: s.g, body: BODIES.steel, air: 0 };
    const Tideal = landingTime(s.h, ideal);
    const Tmax = Math.max(Tideal, ...lanes.map((l) => l.T));
    const vmax = Math.max(Math.sqrt(2 * s.g * s.h), 0.001);
    D = { lanes, Tmax, vmax, ideal, Tideal };
    return D;
  }

  // ---------------- layout: the column *is* the time-zero axis of the graph
  function layout(s) {
    const w = plate.w, h = plate.h;
    const m = Math.min(w, h);
    const padT = Math.max(34, m * 0.1), padB = Math.max(40, m * 0.11);
    const rulerW = Math.max(46, Math.min(70, w * 0.06));
    const left = Math.max(18, w * 0.045) + rulerW;
    const right = w - Math.max(24, w * 0.05);
    const top = padT, bottom = h - padB;
    const laneGap = Math.max(24, Math.min(40, w * 0.03));
    // in space view the column stands in the left third; as time unfolds it slides to become the t=0 axis
    const u = V.unfold ? V.unfold.value : 0;
    // the graph's x axis carries its own metre labels; it moves right to leave room for them,
    // so the cm ruler (a physical object) and the m axis (a mathematical object) never share a line
    const axisRoom = 34 * smooth(clamp(u, 0, 1));
    const graphX = left + laneGap * 0.9 + axisRoom;
    const colX = lerp(Math.max(graphX, w * 0.3), graphX, smooth(clamp(u * 1.4, 0, 1)));
    const plotR = right;
    const sy = (bottom - top) / s.h; // px per metre (space and x-graph share it)
    const shift = colX - graphX;
    return { w, h, left: left + shift, right, top, bottom, rulerW, laneGap, colX, plotL: graphX, plotR, sy, shift };
  }

  // sample position in screen space for the current morph state
  function samplePos(L, D, lane, li, p, v) {
    const xSpace = L.colX + li * L.laneGap;
    const sx = (L.plotR - L.plotL - 20) / D.Tmax;
    const xGraph = L.plotL + p.t * sx;
    const X = lerp(xSpace, xGraph, v.unfold);
    const yDown = L.top + p.x * L.sy;
    const yUp = L.bottom - p.x * L.sy;
    const Y = lerp(yDown, yUp, v.flip);
    return [X, Y];
  }

  // ---------------- drawing
  function draw() {
    if (!ready || !plate.w) return;
    const s = store.get();
    const sk = S();
    const D = derive(s);
    const L = layout(s);
    const v = {}; VIEW_KEYS.forEach((k) => (v[k] = V[k].value));
    const w = plate.w, h = plate.h;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    background(sk, L, s, v);
    if (sk.scene) worldScene(sk, L, s, v, D);
    grid(sk, L, s, v, D);
    if (v.tube > 0.01) tube(sk, L, s, v, D);
    ruler(sk, L, s, v);
    if (sk.gates) gates(sk, L, s, v, D);
    curves(sk, L, s, v, D);
    samples(sk, L, s, v, D);
    bodies(sk, L, s, v, D);
    readouts(sk, L, s, v, D);
    ctx.restore();
    canvas.setAttribute('aria-label', describe(s, D));
  }
  plate.redraw = draw;

  function background(sk, L, s, v) {
    const { w, h } = L;
    if (sk.ground) { ctx.fillStyle = sk.ground; ctx.fillRect(0, 0, w, h); }
    else if (sk.serif || sk.scene) {
      ctx.drawImage(paperTexture(Math.ceil(w), Math.ceil(h), sk.paper), 0, 0, w, h);
    } else { ctx.fillStyle = sk.paper; ctx.fillRect(0, 0, w, h); }
  }

  // Direction C only: a painted world in which the measurement happens.
  function worldScene(sk, L, s, v, D) {
    const { w, h } = L;
    const k = 1 - Math.max(v.unfold, v.tube); // the world recedes as the abstraction arrives
    if (k <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = k;
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#dfe8ea'); sky.addColorStop(0.62, '#eef0e6'); sky.addColorStop(1, '#e6e2d2');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    // a teaching block drawn at the same metre scale as the ruler (3.6 m per storey)
    const storey = 3.6 * L.sy;
    const floors = Math.max(2, Math.ceil(s.h / 3.6));
    const bx = L.colX + L.w * 0.2, bw = Math.min(L.w * 0.36, floors * storey * 1.6);
    const btop = L.bottom - floors * storey - storey * 0.18;
    ctx.fillStyle = 'rgba(224,219,204,.9)';
    ctx.fillRect(bx, btop, bw, L.bottom - btop);
    ctx.strokeStyle = 'rgba(80,76,64,.35)'; ctx.lineWidth = 1;
    ctx.strokeRect(bx, btop, bw, L.bottom - btop);
    const bays = Math.max(4, Math.round(bw / (storey * 0.9)));
    for (let f = 0; f < floors; f++) {
      const y0 = L.bottom - (f + 1) * storey;
      ctx.fillStyle = 'rgba(80,76,64,.10)'; ctx.fillRect(bx, y0 + storey - 3, bw, 3); // slab edge
      for (let c = 0; c < bays; c++) {
        const wx = bx + (c + 0.18) * (bw / bays), ww = (bw / bays) * 0.64;
        ctx.fillStyle = 'rgba(96,110,108,.22)';
        ctx.fillRect(wx, y0 + storey * 0.3, ww, storey * 0.46);
        ctx.strokeStyle = 'rgba(70,70,60,.25)';
        line(ctx, wx + ww / 2, y0 + storey * 0.3, wx + ww / 2, y0 + storey * 0.76);
      }
    }
    ctx.fillStyle = 'rgba(70,70,60,.55)'; ctx.font = font(11, { family: 'sans' });
    ctx.fillText(`教学楼 · 每层约 3.6 m，与左侧标尺同一比例`, bx, btop - 8);
    // coconut palm whose crown is at the release height
    const px = L.colX - 6, crownY = L.top;
    ctx.strokeStyle = '#6f6552'; ctx.lineWidth = Math.max(5, L.w * 0.007); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px - 22, L.bottom + 4);
    ctx.bezierCurveTo(px - 30, L.bottom - (L.bottom - crownY) * 0.4, px - 4, crownY + (L.bottom - crownY) * 0.3, px + 2, crownY + 4);
    ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(80,72,58,.35)';
    for (let i = 0; i < 22; i++) {
      const tt = i / 22, y = lerp(L.bottom, crownY + 8, tt), x = lerp(px - 22, px, Math.pow(tt, 0.7)) - 6 * Math.sin(tt * 3);
      line(ctx, x - 4, y, x + 4, y - 2);
    }
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i - 4) * 0.42 + (i % 2 ? 0.08 : -0.05);
      const len = L.w * 0.09 * (0.8 + (i % 3) * 0.12);
      const ex = px + Math.cos(a) * len * 1.6, ey = crownY + Math.sin(a) * len * 0.5 + len * 0.55;
      ctx.strokeStyle = '#4f6a4a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(px, crownY); ctx.quadraticCurveTo((px + ex) / 2, crownY - len * 0.35, ex, ey); ctx.stroke();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(79,106,74,.75)';
      for (let j = 1; j < 12; j++) {
        const q = j / 12;
        const qx = (1 - q) * (1 - q) * px + 2 * (1 - q) * q * ((px + ex) / 2) + q * q * ex;
        const qy = (1 - q) * (1 - q) * crownY + 2 * (1 - q) * q * (crownY - len * 0.35) + q * q * ey;
        line(ctx, qx, qy, qx + Math.cos(a + 1.2) * 12 * (1 - q * 0.5), qy + 10 * (1 - q * 0.4));
        line(ctx, qx, qy, qx + Math.cos(a - 1.2) * 12 * (1 - q * 0.5), qy + 10 * (1 - q * 0.4));
      }
    }
    // ground
    ctx.fillStyle = 'rgba(160,150,120,.25)'; ctx.fillRect(0, L.bottom, w, h - L.bottom);
    ctx.restore();
  }

  function grid(sk, L, s, v, D) {
    const g = Math.max(v.unfold, v.bars);
    if (g < 0.01) return;
    ctx.save();
    ctx.globalAlpha = g;
    const sx = (L.plotR - L.plotL - 20) / D.Tmax;
    // fine graticule (time in Δt columns, displacement in 10 cm rows)
    ctx.strokeStyle = sk.grid; ctx.lineWidth = 1;
    for (let t = 0; t <= D.Tmax + 1e-9; t += s.dt) line(ctx, L.plotL + t * sx, L.top, L.plotL + t * sx, L.bottom);
    const stepM = niceStep(s.h, 10);
    for (let x = 0; x <= s.h + 1e-9; x += stepM) {
      const y = lerp(L.top + x * L.sy, L.bottom - x * L.sy, v.flip);
      line(ctx, L.plotL, y, L.plotR, y);
    }
    // axes
    ctx.strokeStyle = sk.ink; ctx.fillStyle = sk.ink; ctx.lineWidth = 1.4;
    const yAxisT = lerp(L.top, L.bottom, v.flip);
    const tAxisY = lerp(L.top, L.bottom, v.flip);
    arrow(ctx, L.plotL, tAxisY, L.plotR + 8, tAxisY, 7);
    // displacement axis direction follows flip
    arrow(ctx, L.plotL, lerp(L.top, L.bottom, v.flip), L.plotL, lerp(L.bottom + 14, L.top - 14, v.flip), 7);
    // time ticks
    ctx.font = font(12, { family: sk.numerals === 'mono' ? 'mono' : 'sans' });
    ctx.fillStyle = sk.soft; ctx.textAlign = 'center';
    const tStep = niceStep(D.Tmax, 6);
    for (let t = tStep; t <= D.Tmax + 1e-9; t += tStep) {
      const x = L.plotL + t * sx;
      ctx.strokeStyle = sk.ink; line(ctx, x, tAxisY - 4, x, tAxisY + 4);
      ctx.fillText(fmt(t, 2), x, tAxisY + (v.flip > 0.5 ? 18 : -9));
    }
    // displacement ticks: the axis's own labels, in metres (the ruler beside it is in cm)
    const xa0 = 1 - v.bars;
    if (xa0 > 0.02) {
      ctx.save();
      ctx.globalAlpha = g * xa0;
      const xStep = niceStep(s.h, 5);
      ctx.textAlign = 'right'; ctx.fillStyle = SEM.x; ctx.strokeStyle = SEM.x;
      for (let x = xStep; x <= s.h + 1e-9; x += xStep) {
        const y = lerp(L.top + x * L.sy, L.bottom - x * L.sy, v.flip);
        line(ctx, L.plotL - 4, y, L.plotL + 4, y);
        ctx.fillText(fmt(x, xStep < 1 ? 1 : 0), L.plotL - 7, y + 4);
      }
      ctx.restore();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = SEM.t;
    ctx.font = font(15, { family: 'math', italic: true, weight: 500 });
    ctx.fillText('t / s', L.plotR - 16, tAxisY + (v.flip > 0.5 ? 34 : -22));
    // the vertical axis is x (displacement) until the bars take over, then v
    const xa = 1 - v.bars;
    ctx.globalAlpha = g * xa;
    ctx.fillStyle = SEM.x;
    ctx.fillText('x / m', L.plotL + 10, lerp(L.bottom + 4, L.top - 4, v.flip));
    ctx.globalAlpha = g * v.bars;
    ctx.fillStyle = SEM.v;
    ctx.fillText('v / (m·s⁻¹)', L.plotL + 10, L.top - 4);
    // v ticks
    if (v.bars > 0.02) {
      const sv = (L.bottom - L.top) / D.vmax;
      const vs = niceStep(D.vmax, 5);
      ctx.font = font(12, { family: sk.numerals === 'mono' ? 'mono' : 'sans' });
      ctx.textAlign = 'right';
      for (let q = vs; q <= D.vmax + 1e-9; q += vs) {
        const y = L.bottom - q * sv;
        ctx.strokeStyle = SEM.v; line(ctx, L.plotL - 4, y, L.plotL + 4, y);
        ctx.fillStyle = SEM.v; ctx.fillText(fmt(q, 1), L.plotL - 8, y + 4);
      }
      ctx.textAlign = 'left';
    }
    ctx.restore();
  }

  // The ruler is a physical object standing beside the column: a strip with a face, an edge and
  // centimetre graduations, zero at the release point. It never turns into the graph's axis: during
  // unfold it stays a ruler (dimmed, at the left margin) and the x axis brings its own labels in m;
  // it does not flip (a real ruler cannot), it fades out as the graph turns over.
  function ruler(sk, L, s, v) {
    const a = (1 - v.unfold * 0.45) * (1 - v.flip);
    const x1 = L.left - 8;
    ctx.save();
    ctx.font = font(12, { family: sk.numerals === 'mono' ? 'mono' : 'sans' });
    const labelW = ctx.measureText(`${Math.round(s.h * 100)}`).width;
    const x0 = Math.max(2, x1 - Math.max(L.rulerW - 12, labelW + 26));
    ctx.globalAlpha = a;
    // ruler body: a face with a border, like a wooden/plastic metre stick
    ctx.fillStyle = sk.ruler.face && sk.ruler.face !== 'rgba(255,253,246,.0)' ? sk.ruler.face : 'rgba(255,253,247,.75)';
    ctx.strokeStyle = sk.ruler.edge; ctx.lineWidth = 1;
    roundRect(ctx, x0, L.top - 24, x1 - x0, L.bottom - L.top + 32, 3); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 1.2;
    line(ctx, x1, L.top - 6, x1, L.bottom + 6);
    const yOf = (m) => L.top + m * L.sy;
    // ticks: choose resolution so ticks are ≥ 3 px apart
    const minor = L.sy * 0.01 >= 3 ? 0.01 : L.sy * 0.05 >= 3 ? 0.05 : L.sy * 0.1 >= 3 ? 0.1 : 0.5;
    const major = minor <= 0.01 ? 0.1 : minor <= 0.05 ? 0.5 : minor <= 0.1 ? 1 : 5;
    const mid = major / 2;
    ctx.lineWidth = 1;
    for (let m = 0, i = 0; m <= s.h + 1e-9; m = ++i * minor) {
      const isMaj = Math.abs(m / major - Math.round(m / major)) < 1e-6;
      const isMid = !isMaj && Math.abs(m / mid - Math.round(m / mid)) < 1e-6;
      const len = isMaj ? 16 : isMid ? 10 : 5;
      const y = yOf(m);
      line(ctx, x1, y, x1 - len, y);
      if (isMaj) {
        ctx.fillStyle = sk.ink;
        ctx.font = font(12, { family: sk.numerals === 'mono' ? 'mono' : 'sans' });
        ctx.textAlign = 'right';
        ctx.fillText(`${Math.round(m * 100)}`, x1 - 19, y + 4); // always centimetres
      }
    }
    // the unit is printed on the ruler itself
    ctx.textAlign = 'center';
    ctx.font = font(11, { family: 'sans', weight: 600 });
    ctx.fillStyle = sk.soft;
    ctx.fillText('cm', (x0 + x1) / 2, L.top - 11);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = a;
    // release mark + floor
    ctx.strokeStyle = sk.ink; ctx.lineWidth = 1.5;
    if (v.unfold < 0.98) {
      ctx.globalAlpha = a * (1 - v.flip);
      const fx0 = L.colX - L.laneGap * 0.6, fx1 = L.colX + L.laneGap * (s.lanes.length - 0.4);
      line(ctx, fx0, L.bottom, fx1 + 8, L.bottom);
      ctx.lineWidth = 1;
      for (let x = fx0; x < fx1 + 8; x += 6) line(ctx, x, L.bottom, x - 5, L.bottom + 6);
      // the release clamp: a small electromagnet holder
      ctx.fillStyle = sk.ink;
      ctx.fillRect(fx0 - 4, L.top - 16, fx1 - fx0 + 12, 6);
      ctx.font = font(11, { family: 'sans' }); ctx.textAlign = 'left'; ctx.fillStyle = sk.soft;
    }
    ctx.restore();
    // height handle (drag to change h) — hint when hovered
    if (interactive && v.unfold < 0.5 && hover && hover.kind === 'height') {
      ctx.save(); ctx.strokeStyle = SEM.x; ctx.setLineDash([3, 3]);
      line(ctx, L.left - L.rulerW, L.bottom, L.right, L.bottom);
      ctx.restore();
    }
  }

  // Direction B: light gates with timers at fixed heights
  function gates(sk, L, s, v, D) {
    if (v.unfold > 0.9) return;
    const lane = D.lanes[0];
    ctx.save();
    ctx.globalAlpha = 1 - v.unfold;
    const marks = [0.25, 0.5, 0.75, 1].map((q) => q * s.h);
    marks.forEach((xm, i) => {
      const y = L.top + xm * L.sy;
      const tg = landingTime(xm, lane.opts);
      const passed = s.t >= tg;
      ctx.strokeStyle = '#3f4743'; ctx.lineWidth = 2;
      const gx = L.colX - 14, gw = L.laneGap * s.lanes.length + 8;
      ctx.strokeRect(gx, y - 4, gw, 8);
      ctx.fillStyle = passed ? '#c94a2a' : '#7c847f';
      ctx.beginPath(); ctx.arc(gx + gw + 10, y, 3, 0, 7); ctx.fill();
      ctx.font = font(12, { family: 'mono' }); ctx.fillStyle = sk.ink; ctx.textAlign = 'left';
      ctx.fillText(passed ? `${tg.toFixed(3)} s` : '—.——— s', gx + gw + 18, y + 4);
    });
    ctx.restore();
  }

  function tube(sk, L, s, v, D) {
    const n = s.lanes.length;
    const x0 = L.colX - L.laneGap * 0.7, x1 = L.colX + L.laneGap * (n - 0.3);
    const y0 = L.top - 22, y1 = L.bottom + 4;
    ctx.save();
    ctx.globalAlpha = v.tube * (1 - v.unfold);
    // glass: two walls, a highlight, a darker meniscus edge at the caps, air density as faint tint
    const gr = ctx.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, 'rgba(120,150,150,.20)'); gr.addColorStop(0.18, 'rgba(255,255,255,.35)');
    gr.addColorStop(0.5, `rgba(170,190,190,${0.05 + 0.1 * s.air})`); gr.addColorStop(0.85, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(110,140,140,.22)');
    ctx.fillStyle = gr;
    roundRect(ctx, x0, y0, x1 - x0, y1 - y0, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(40,60,58,.55)'; ctx.lineWidth = 1.2;
    roundRect(ctx, x0, y0, x1 - x0, y1 - y0, 14); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2;
    line(ctx, x0 + 6, y0 + 18, x0 + 6, y1 - 18);
    // valve and gauge reading
    ctx.fillStyle = sk.ink; ctx.fillRect((x0 + x1) / 2 - 5, y0 - 12, 10, 12);
    ctx.font = font(12, { family: 'sans' }); ctx.textAlign = 'left'; ctx.fillStyle = sk.ink;
    const kPa = (101.3 * s.air);
    ctx.fillText(`管内气压 ≈ ${kPa < 1 ? kPa.toFixed(2) : kPa.toFixed(0)} kPa`, x1 + 12, y0 + 6);
    ctx.restore();
  }

  function curves(sk, L, s, v, D) {
    const g = v.unfold;
    if (g < 0.02 && v.bars < 0.02) return;
    const sx = (L.plotR - L.plotL - 20) / D.Tmax;
    ctx.save();
    // x–t curve, drawn only up to the current time (the graph is *written* by the motion)
    if (v.bars < 0.98) {
      D.lanes.forEach((lane, li) => {
        const tEnd = Math.min(s.t, lane.T);
        ctx.globalAlpha = g * (1 - v.bars);
        ctx.strokeStyle = SEM.x; ctx.lineWidth = 2.2;
        ctx.setLineDash(li ? [7, 4] : []);
        ctx.beginPath();
        const N = 120;
        for (let i = 0; i <= N; i++) {
          const t = (tEnd * i) / N;
          const p = stateAt(t, lane.opts);
          const X = L.plotL + t * sx;
          const Y = lerp(L.top + p.x * L.sy, L.bottom - p.x * L.sy, v.flip);
          i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
        }
        ctx.stroke();
      });
      ctx.setLineDash([]);
      // ideal comparison ghost
      if (v.ideal > 0.02) {
        ctx.globalAlpha = g * v.ideal * (1 - v.bars) * 0.9;
        ctx.strokeStyle = sk.soft; ctx.lineWidth = 1.3; ctx.setLineDash([2, 4]);
        ctx.beginPath();
        for (let i = 0; i <= 100; i++) {
          const t = (D.Tideal * i) / 100;
          const x = 0.5 * s.g * t * t;
          const X = L.plotL + t * sx, Y = lerp(L.top + x * L.sy, L.bottom - x * L.sy, v.flip);
          i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
        }
        ctx.stroke(); ctx.setLineDash([]);
        ctx.font = font(12, { family: 'sans' }); ctx.fillStyle = sk.soft;
        const lx = L.plotL + D.Tideal * sx;
        ctx.fillText('理想（无空气）', lx - 40, lerp(L.bottom, L.top, v.flip) + (v.flip > 0.5 ? -8 : 16));
      }
    }
    // v–t: line through bar tops (fit) and the theoretical line
    if (v.bars > 0.02) {
      const sv = (L.bottom - L.top) / D.vmax;
      D.lanes.forEach((lane, li) => {
        // theory curve v(t), only once bars are up
        ctx.globalAlpha = v.bars * 0.35;
        ctx.strokeStyle = SEM.v; ctx.lineWidth = 1.2; ctx.setLineDash([3, 4]);
        ctx.beginPath();
        for (let i = 0; i <= 100; i++) {
          const t = (lane.T * i) / 100;
          const X = L.plotL + t * sx, Y = L.bottom - stateAt(t, lane.opts).v * sv;
          i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
        }
        ctx.stroke(); ctx.setLineDash([]);
      });
      if (v.fit > 0.02) {
        const lane = D.lanes[0];
        const n = Math.min(lane.dx.length, Math.max(2, Math.floor(s.t / s.dt)));
        const xs = [], ys = [];
        for (let i = 0; i < n; i++) { xs.push((i + 0.5) * s.dt); ys.push(lane.dx[i] / s.dt); }
        const f = fitLine(xs, ys);
        const tEnd = Math.min(lane.T, D.Tmax);
        ctx.globalAlpha = v.fit;
        ctx.strokeStyle = SEM.a; ctx.lineWidth = 2.4;
        const X0 = L.plotL, Y0 = L.bottom - f.a * sv;
        const X1 = L.plotL + tEnd * v.fit * sx, Y1 = L.bottom - (f.a + f.b * tEnd * v.fit) * sv;
        line(ctx, X0, Y0, X1, Y1);
        // slope triangle: Δv over a 2Δt run, labelled g
        if (v.fit > 0.6 && n >= 4) {
          const ta = xs[1], tb = xs[Math.min(n - 1, 5)];
          const xa = L.plotL + ta * sx, xb = L.plotL + tb * sx;
          const ya = L.bottom - (f.a + f.b * ta) * sv, yb = L.bottom - (f.a + f.b * tb) * sv;
          ctx.lineWidth = 1.2; ctx.strokeStyle = SEM.a;
          line(ctx, xa, ya, xb, ya); line(ctx, xb, ya, xb, yb);
          ctx.font = font(13, { family: 'math', italic: true }); ctx.fillStyle = SEM.t;
          ctx.fillText('Δt', (xa + xb) / 2 - 6, ya + 16);
          ctx.fillStyle = SEM.v; ctx.fillText('Δv', xb + 6, (ya + yb) / 2 + 4);
          varLabel(ctx, xb + 30, (ya + yb) / 2 + 26, 'k', `${f.b.toFixed(2)}`, 'm/s²', SEM.a, 15);
        }
        D.fit = f;
      }
    }
    ctx.restore();
  }

  function samples(sk, L, s, v, D) {
    const show = Math.max(v.strobe, v.unfold);
    if (show < 0.02) return;
    const sx = (L.plotR - L.plotL - 20) / D.Tmax;
    const sv = (L.bottom - L.top) / D.vmax;
    ctx.save();
    D.lanes.forEach((lane, li) => {
      const n = lane.pts.length;
      const visible = lane.pts.filter((p) => p.t <= s.t + 1e-9);
      // Δx gaps → bars (v–t)
      for (let i = 0; i < visible.length - 1; i++) {
        const p = visible[i], q = visible[i + 1];
        const [X1, Y1] = samplePos(L, D, lane, li, p, v);
        const [X2, Y2] = samplePos(L, D, lane, li, q, v);
        const b = smooth(v.bars);
        if (b > 0.001) {
          // the gap segment travels to the baseline and becomes a bar of height Δx/Δt
          const vbar = (q.x - p.x) / s.dt;
          const bx0 = lerp(X2 - 1, L.plotL + p.t * sx + 1, b);
          const bx1 = lerp(X2 + 1, L.plotL + q.t * sx - 1, b);
          const top = lerp(Math.min(Y1, Y2), L.bottom - vbar * sv, b);
          const bot = lerp(Math.max(Y1, Y2), L.bottom, b);
          ctx.globalAlpha = 0.25 + 0.55 * b;
          ctx.fillStyle = li ? 'rgba(184,70,43,.18)' : 'rgba(184,70,43,.24)';
          ctx.fillRect(bx0, top, bx1 - bx0, bot - top);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = lerpColor(SEM.x, SEM.v, b); ctx.lineWidth = 1.4;
          ctx.strokeRect(bx0, top, bx1 - bx0, bot - top);
          // bar-top tick: midpoint time
          if (b > 0.9) {
            ctx.fillStyle = SEM.v;
            ctx.beginPath(); ctx.arc((bx0 + bx1) / 2, top, 2.6, 0, 7); ctx.fill();
          }
        } else if (v.labels > 0.5 && li === 0 && v.unfold > 0.15 && v.unfold < 0.99) {
          // during unfolding the gap is shown as a thin x-coloured segment
          ctx.strokeStyle = SEM.x; ctx.globalAlpha = 0.5; ctx.lineWidth = 1;
          line(ctx, X2, Y1, X2, Y2);
          ctx.globalAlpha = 1;
        }
      }
      // exposures
      const bfade = 1 - smooth(v.bars);
      visible.forEach((p, i) => {
        const [X, Y] = samplePos(L, D, lane, li, p, v);
        const r = Math.max(2.4, bodyRadius(L, lane.body) * lerp(1, 0.32, v.unfold));
        ctx.globalAlpha = show * bfade * (s.selected === p.k && li === 0 ? 1 : 0.9);
        if (sk.gates || !sk.serif) {
          ctx.fillStyle = 'rgba(22,32,29,.10)'; ctx.strokeStyle = sk.ink; ctx.lineWidth = 1;
        } else {
          ctx.fillStyle = sk.paper; ctx.strokeStyle = sk.ink; ctx.lineWidth = 1.1;
        }
        ctx.beginPath(); ctx.arc(X, Y, r, 0, 7); ctx.fill(); ctx.stroke();
        if (v.unfold > 0.3) { ctx.fillStyle = SEM.x; ctx.beginPath(); ctx.arc(X, Y, 2.2, 0, 7); ctx.fill(); }
        if (s.selected === p.k && li === 0) {
          ctx.strokeStyle = SEM.t; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.arc(X, Y, r + 5, 0, 7); ctx.stroke();
        }
      });
      // Δx brackets on the strobe column (space view only)
      if (li === 0 && !sk.gates && v.labels > 0.5 && v.strobe > 0.5 && v.unfold < 0.2 && visible.length > 1) {
        ctx.globalAlpha = (1 - v.unfold * 5) * v.strobe;
        const bx = L.colX + L.laneGap * (s.lanes.length - 0.35) + 10;
        const fs = clamp(L.sy * s.dt * 0.6, 9, 13);
        ctx.font = font(fs, { family: 'sans' });
        const gaps = Math.min(visible.length - 1, 14);
        for (let i = 0; i < gaps; i++) {
          const p = visible[i], q = visible[i + 1];
          const y1 = L.top + p.x * L.sy, y2 = L.top + q.x * L.sy;
          if (y2 - y1 < 7) continue;
          ctx.strokeStyle = SEM.x; ctx.lineWidth = 1;
          line(ctx, bx, y1 + 1, bx + 5, y1 + 1); line(ctx, bx + 5, y1 + 1, bx + 5, y2 - 1); line(ctx, bx, y2 - 1, bx + 5, y2 - 1);
          ctx.fillStyle = SEM.x; ctx.textAlign = 'left';
          if (y2 - y1 > fs + 2) ctx.fillText(`${(lane.dx[i] * 100).toFixed(1)}`, bx + 9, (y1 + y2) / 2 + fs * 0.35);
          // second difference, in the acceleration colour
          if (i > 0 && y2 - y1 > fs + 2 && L.w > 560) {
            ctx.fillStyle = SEM.a; ctx.globalAlpha *= 0.85;
            ctx.fillText(`+${(lane.ddx[i - 1] * 100).toFixed(2)}`, bx + 50, (y1 + y2) / 2 + fs * 0.35);
            ctx.globalAlpha = (1 - v.unfold * 5) * v.strobe;
          }
        }
        ctx.fillStyle = sk.soft; ctx.font = font(11, { family: 'sans' });
        ctx.fillText('Δx / cm', bx + 6, L.top - 12);
        if (L.w > 560) { ctx.fillStyle = SEM.a; ctx.fillText('相邻之差', bx + 50, L.top - 12); }
      }
    });
    ctx.restore();
  }

  function bodies(sk, L, s, v, D) {
    const a = 1 - v.unfold;
    D.lanes.forEach((lane, li) => {
      const t = Math.min(s.t, lane.T);
      const p = stateAt(t, lane.opts);
      const x = L.colX + li * L.laneGap;
      const y = L.top + p.x * L.sy;
      // on the graph: the live point riding the curve
      if (v.unfold > 0.02 && v.bars < 0.98) {
        const sx = (L.plotR - L.plotL - 20) / D.Tmax;
        const X = L.plotL + t * sx, Y = lerp(L.top + p.x * L.sy, L.bottom - p.x * L.sy, v.flip);
        ctx.save(); ctx.globalAlpha = v.unfold * (1 - v.bars);
        ctx.strokeStyle = SEM.t; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
        line(ctx, X, lerp(L.top, L.bottom, v.flip), X, Y);
        ctx.setLineDash([]);
        ctx.fillStyle = SEM.x; ctx.beginPath(); ctx.arc(X, Y, 4.5, 0, 7); ctx.fill();
        ctx.restore();
      }
      if (a < 0.02) return;
      ctx.save(); ctx.globalAlpha = a;
      // motion streak for fast bodies (the eye's persistence, not decoration): length ∝ v·(1/60 s)
      const streak = p.v * L.sy / 60;
      if (streak > 3 && s.playing) {
        const gr = ctx.createLinearGradient(x, y - streak, x, y);
        gr.addColorStop(0, 'rgba(29,36,34,0)'); gr.addColorStop(1, 'rgba(29,36,34,.18)');
        ctx.fillStyle = gr; ctx.fillRect(x - bodyRadius(L, lane.body) * 0.8, y - streak, bodyRadius(L, lane.body) * 1.6, streak);
      }
      drawBody(sk, lane.body, x, y, bodyRadius(L, lane.body), t, li);
      // velocity arrow grows with v — same red as every other v in the lesson
      if (v.labels > 0.5 && p.v > 0.02) {
        const len = Math.min(L.bottom - y, (p.v / D.vmax) * (L.bottom - L.top) * 0.35);
        if (len > 6) {
          ctx.strokeStyle = SEM.v; ctx.fillStyle = SEM.v; ctx.lineWidth = 2;
          const ox = x + bodyRadius(L, lane.body) + 4 + (s.lanes.length > 1 ? 0 : 0);
          arrow(ctx, ox, y, ox, y + len, 6);
        }
      }
      ctx.restore();
    });
  }

  function bodyRadius(L, body) {
    const r = (body.material === 'sheet' ? 0.03 : body.d / 2) * L.sy;
    return clamp(r, 7, 22);
  }

  function drawBody(sk, body, x, y, r, t, li) {
    ctx.save();
    const m = body.material;
    if (m === 'steel') {
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, '#d7dcdf'); g.addColorStop(0.6, '#7d878c'); g.addColorStop(0.85, '#3b4246'); g.addColorStop(1, '#22282b');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; // horizon reflection band
      ctx.beginPath(); ctx.ellipse(x, y + r * 0.15, r * 0.85, r * 0.18, 0, 0, Math.PI); ctx.stroke();
    } else if (m === 'celluloid') {
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.15, x, y, r);
      g.addColorStop(0, '#fffefb'); g.addColorStop(0.7, '#ece8dc'); g.addColorStop(1, '#bdb7a6');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(120,112,92,.5)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.arc(x, y, r * 0.98, 0.3, 2.6); ctx.stroke(); // seam
    } else if (m === 'paper') {
      // crumpled: an irregular polygon with flat facets
      const n = 11, pts = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + t * 2; const rr = r * (0.78 + 0.22 * Math.sin(i * 2.7 + 1.3)); pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); }
      ctx.fillStyle = '#f7f5ee'; ctx.strokeStyle = 'rgba(40,40,36,.75)'; ctx.lineWidth = 0.9;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.fill(); ctx.stroke();
      for (let i = 0; i < n; i += 2) { ctx.fillStyle = `rgba(80,76,64,${0.08 + (i % 3) * 0.05})`; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(...pts[i]); ctx.lineTo(...pts[(i + 1) % n]); ctx.closePath(); ctx.fill(); }
    } else if (m === 'sheet') {
      const tilt = Math.sin(t * 5.3 + li) * 0.35;
      ctx.translate(x, y); ctx.rotate(tilt);
      ctx.fillStyle = '#fbfaf5'; ctx.strokeStyle = 'rgba(40,40,36,.8)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-r * 1.6, -2); ctx.quadraticCurveTo(0, -5, r * 1.6, -2); ctx.lineTo(r * 1.6, 2); ctx.quadraticCurveTo(0, -1, -r * 1.6, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (m === 'feather') {
      const sway = Math.sin(t * 3.1) * 0.5;
      ctx.translate(x, y); ctx.rotate(-0.9 + sway);
      ctx.strokeStyle = 'rgba(60,58,50,.9)'; ctx.lineWidth = 1;
      line(ctx, -r * 1.4, 0, r * 1.4, 0);
      ctx.strokeStyle = 'rgba(90,88,78,.55)'; ctx.lineWidth = 0.7;
      for (let i = -9; i <= 9; i++) {
        const q = i / 9, xx = q * r * 1.3, len = r * 0.7 * Math.sqrt(1 - q * q * 0.85);
        line(ctx, xx, 0, xx + len * 0.5, -len); line(ctx, xx, 0, xx + len * 0.5, len * 0.9);
      }
    } else if (m === 'coin') {
      const tilt = Math.sin(t * 7 + li) * 0.25;
      ctx.translate(x, y); ctx.rotate(tilt);
      const g = ctx.createLinearGradient(-r, 0, r, 0);
      g.addColorStop(0, '#9c8f6a'); g.addColorStop(0.45, '#efe6c6'); g.addColorStop(1, '#8a7d58');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.32, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(60,52,30,.8)'; ctx.lineWidth = 0.9; ctx.stroke();
    } else if (m === 'coconut') {
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r * 1.05);
      g.addColorStop(0, '#b7c27a'); g.addColorStop(0.6, '#6f8a3e'); g.addColorStop(1, '#3e4f25');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.1, 0.2, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(40,50,25,.6)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.ellipse(x, y, r * 0.5, r * 1.08, 0.2, -1.4, 1.4); ctx.stroke();
    }
    if (sk.hatch && m !== 'sheet' && m !== 'feather' && m !== 'coin') {
      // ink contour and a few hatch lines on the shadow side: the book's drawing hand
      ctx.strokeStyle = sk.ink; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
      ctx.strokeStyle = 'rgba(29,36,34,.28)'; ctx.lineWidth = 0.7;
      for (let k = -r; k < r; k += 3) line(ctx, x + k + r * 0.4, y + r, x + k + r * 1.2, y - r * 0.2);
      ctx.restore();
    }
    ctx.restore();
  }

  function readouts(sk, L, s, v, D) {
    if (v.labels < 0.5) return;
    const lane = D.lanes[0];
    const t = Math.min(s.t, lane.T);
    const p = stateAt(t, lane.opts);
    const fs = clamp(L.w * 0.013, 12, 17);
    ctx.save();
    if (v.unfold < 0.5) {
      // tag follows the body (visualrambling-style), leader line to the body
      const x = L.colX + L.laneGap * (s.lanes.length - 1) + bodyRadius(L, lane.body) + (v.strobe > 0.5 ? 110 : 26);
      const y = clamp(L.top + p.x * L.sy, L.top + fs, L.bottom - fs * 3.6);
      ctx.globalAlpha = 1 - v.unfold * 2;
      ctx.strokeStyle = sk.faint; ctx.lineWidth = 1;
      line(ctx, L.colX + L.laneGap * (s.lanes.length - 1) + bodyRadius(L, lane.body) + 3, L.top + p.x * L.sy, x - 6, y - fs * 0.3);
      varLabel(ctx, x, y, 't', t.toFixed(2), 's', SEM.t, fs);
      varLabel(ctx, x, y + fs * 1.45, 'x', p.x.toFixed(2), 'm', SEM.x, fs);
      varLabel(ctx, x, y + fs * 2.9, 'v', p.v.toFixed(2), 'm/s', SEM.v, fs);
      if (s.lanes.length > 1) {
        ctx.font = font(fs * 0.8, { family: 'sans' }); ctx.fillStyle = sk.soft;
        ctx.fillText(`（${lane.body.name}）`, x, y + fs * 4.2);
      }
    } else {
      // graph corner readout
      ctx.globalAlpha = (v.unfold - 0.5) * 2;
      const x = L.plotR - fs * 9, y = v.flip > 0.5 ? L.top + fs * 0.5 : L.bottom - fs * 2.2;
      varLabel(ctx, x, y, 't', t.toFixed(2), 's', SEM.t, fs);
      if (v.bars < 0.5) varLabel(ctx, x, y + fs * 1.5, 'x', p.x.toFixed(2), 'm', SEM.x, fs);
      else varLabel(ctx, x, y + fs * 1.5, 'v', p.v.toFixed(2), 'm/s', SEM.v, fs);
    }
    // body labels under lanes when comparing
    if (s.lanes.length > 1 && v.unfold < 0.5) {
      ctx.globalAlpha = 1 - v.unfold * 2;
      ctx.font = font(11, { family: 'sans' }); ctx.fillStyle = sk.soft; ctx.textAlign = 'center';
      s.lanes.forEach((id, i) => ctx.fillText(BODIES[id].name, L.colX + i * L.laneGap, L.bottom + 20 + (i % 2) * 13));
    }
    ctx.restore();
  }

  function describe(s, D) {
    const lane = D.lanes[0];
    const p = stateAt(Math.min(s.t, lane.T), lane.opts);
    return `${lane.body.name}从 ${s.h} 米高处由静止释放，t=${s.t.toFixed(2)} 秒时下落 ${p.x.toFixed(2)} 米，速度 ${p.v.toFixed(2)} 米每秒。`;
  }

  // ---------------- time
  let stopTick = null;
  function play() {
    const s = store.get();
    const D = derive(s);
    const T = Math.max(...D.lanes.map((l) => l.T));
    if (s.t >= T - 1e-6) store.set({ t: 0, ended: false });
    store.set({ playing: true });
    if (stopTick) return;
    stopTick = tick((dt) => {
      const st = store.get();
      if (!st.playing) { stopTick = null; return false; }
      const nt = st.t + dt * st.rate * motion.scale;
      if (nt >= T) { store.set({ t: T, playing: false, ended: true }, 'clock'); stopTick = null; onEvent && onEvent('landed'); return false; }
      store.set({ t: nt }, 'clock');
      return true;
    });
  }
  function pause() { store.set({ playing: false }); }
  function stepFrame(dir = 1) {
    const s = store.get();
    const D = derive(s);
    const T = Math.max(...D.lanes.map((l) => l.T));
    const k = Math.round(s.t / s.dt) + dir;
    store.set({ playing: false, t: clamp(k * s.dt, 0, T) });
  }

  // ---------------- pointer: drag the body = drag time; drag the graph = drag time; drag floor = height
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    const zf = plate.zoom || 1; const px = (e.clientX - r.left) / zf, py = (e.clientY - r.top) / zf;
    const s = store.get(), D = derive(s), L = layout(s);
    const v = {}; VIEW_KEYS.forEach((k) => (v[k] = V[k].value));
    if (v.unfold < 0.5) {
      for (let li = 0; li < D.lanes.length; li++) {
        const lane = D.lanes[li];
        const p = stateAt(Math.min(s.t, lane.T), lane.opts);
        const x = L.colX + li * L.laneGap, y = L.top + p.x * L.sy;
        if (Math.hypot(px - x, py - y) < Math.max(18, bodyRadius(L, lane.body) + 8)) return { kind: 'body', li };
      }
      if (Math.abs(py - L.bottom) < 9 && px > L.colX - L.laneGap && px < L.colX + L.laneGap * (s.lanes.length + 1)) return { kind: 'height' };
      // strobe samples
      if (v.strobe > 0.5) {
        const lane = D.lanes[0];
        for (const p of lane.pts) {
          if (p.t > s.t + 1e-9) break;
          const y = L.top + p.x * L.sy;
          if (Math.abs(py - y) < 6 && Math.abs(px - L.colX) < 14) return { kind: 'sample', k: p.k };
        }
      }
      if (px > L.colX - L.laneGap && px < L.colX + L.laneGap * s.lanes.length && py > L.top - 10 && py < L.bottom) return { kind: 'column' };
    } else if (px >= L.plotL - 10 && px <= L.plotR + 10 && py >= L.top - 10 && py <= L.bottom + 20) {
      return { kind: 'graph' };
    }
    return null;
  }
  function timeFromPointer(e, h0) {
    const r = canvas.getBoundingClientRect();
    const zf = plate.zoom || 1; const px = (e.clientX - r.left) / zf, py = (e.clientY - r.top) / zf;
    const s = store.get(), D = derive(s), L = layout(s);
    if (h0.kind === 'graph') {
      const sx = (L.plotR - L.plotL - 20) / D.Tmax;
      return clamp((px - L.plotL) / sx, 0, Math.max(...D.lanes.map((l) => l.T)));
    }
    // invert x(t) for the dragged lane by bisection
    const lane = D.lanes[h0.li || 0];
    const xm = clamp((py - L.top) / L.sy, 0, s.h);
    let lo = 0, hi = lane.T;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; (stateAt(mid, lane.opts).x < xm ? (lo = mid) : (hi = mid)); }
    return lo;
  }
  if (interactive) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointermove', (e) => {
      if (drag) {
        if (drag.kind === 'height') {
          const r = canvas.getBoundingClientRect();
          const s = store.get(), L = layout(s);
          // dragging the floor down by Δpx raises the height keeping the px/m scale at drag start
          const nh = clamp(drag.h0 + ((e.clientY - r.top) / (plate.zoom || 1) - drag.y0) / drag.sy0, 0.5, 20);
          store.set({ h: Math.round(nh * 10) / 10, t: 0, playing: false, ended: false });
        } else {
          store.set({ t: timeFromPointer(e, drag), playing: false });
        }
        return;
      }
      const hv = pick(e);
      if ((hv && hv.kind) !== (hover && hover.kind)) { hover = hv; draw(); }
      canvas.style.cursor = !hv ? 'default' : hv.kind === 'height' ? 'ns-resize' : hv.kind === 'graph' ? 'ew-resize' : hv.kind === 'sample' ? 'pointer' : 'grab';
    });
    canvas.addEventListener('pointerdown', (e) => {
      const hv = pick(e);
      if (!hv) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      if (hv.kind === 'sample') { store.set({ selected: store.get().selected === hv.k ? -1 : hv.k }); onEvent && onEvent('select', hv.k); return; }
      if (hv.kind === 'height') {
        const s = store.get(), L = layout(s);
        drag = { kind: 'height', h0: s.h, y0: (e.clientY - canvas.getBoundingClientRect().top) / (plate.zoom || 1), sy0: L.sy };
        return;
      }
      drag = hv;
      store.set({ t: timeFromPointer(e, hv), playing: false });
      onEvent && onEvent('scrub');
    });
    const end = () => { drag = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  // ---------------- store → view
  const unsub = store.subscribe((s, changed) => {
    if (changed.includes('view')) VIEW_KEYS.forEach((k) => V[k].to(s.view[k] || 0));
    draw();
  });
  // apply current view immediately (no spring on mount)
  ready = true;
  VIEW_KEYS.forEach((k) => V[k].set(store.get().view[k] || 0));
  draw();

  return {
    canvas, play, pause, stepFrame, draw,
    toggle() { store.get().playing ? pause() : play(); },
    landing() { const s = store.get(); return Math.max(...derive(s).lanes.map((l) => l.T)); },
    derived: () => derive(store.get()),
    fit: () => D && D.fit,
    resize: () => { plate.fit(); draw(); },
    dispose() { unsub(); plate.dispose(); canvas.remove(); stopTick && stopTick(); },
  };
}

// ---------------------------------------------------------------- utils
function niceStep(range, target) {
  const raw = range / target;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
}
function fmt(x, d) { return (Math.round(x * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function lerpColor(a, b, t) { const A = hex(a), B = hex(b); return `rgb(${A.map((x, i) => Math.round(lerp(x, B[i], t))).join(',')})`; }
