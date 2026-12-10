// Cell structure & the division of labour among organelles · Knowledge Object.
//
// One cell, one set of organelle objects (positions in µm, a depth z for each), read several ways:
//   schem    the textbook section: every organelle drawn in the plane of the cut (z → 0)
//   solid    the same objects at their real depths in a thick slice that tilts back — the section is one plane of it
//   membrane the same objects recoloured by how many membranes bound them (double / single / none)
//   focus    one organelle, enlarged in place, with its inner structure; the rest of the cell stays as context
//   path     a secretory protein travels ribosome → rough ER → vesicle → Golgi → vesicle → cell membrane,
//            timed by the pulse-chase experiment quoted in the textbook (3 / 17 / 117 min)
// Sizes are in proportion (cell ≈ 20 µm, nucleus ≈ 6 µm, mitochondria ≈ 0.7 × 2 µm) except where marked
// (ribosomes, vesicles, centrioles are drawn larger than scale and the legend says so).
import { SEM, makePlate, paperTexture, font, lerp, clamp, smooth, seg } from '../core/plate.js';
import { spring, tick, motion } from '../core/clock.js';

export const meta = { id: 'cell', title: '细胞器之间的分工合作', representations: ['schem', 'solid', 'membrane', 'focus', 'path'] };
const VIEWS = ['solid', 'membrane', 'focus', 'path'];

export const ORGANELLES = {
  membrane: { name: '细胞膜', mem: 1, fn: '系统的边界：控制物质进出，进行细胞间的信息交流。', both: true },
  wall: { name: '细胞壁', mem: -1, fn: '主要由纤维素和果胶构成，支持和保护植物细胞。不属于生物膜。', plant: true },
  nucleus: { name: '细胞核', mem: 2, fn: '遗传信息库，细胞代谢和遗传的控制中心。核膜是双层膜，核孔实现核质之间的物质交换和信息交流。', both: true },
  rer: { name: '粗面内质网', mem: 1, fn: '附着核糖体，对肽链进行加工、折叠；是蛋白质等大分子运输的通道。', both: true },
  ser: { name: '光面内质网', mem: 1, fn: '脂质合成的“车间”。', both: true },
  golgi: { name: '高尔基体', mem: 1, fn: '对来自内质网的蛋白质进行加工、分类和包装的“车间”及“发送站”。', both: true },
  mito: { name: '线粒体', mem: 2, fn: '有氧呼吸的主要场所，细胞的“动力车间”。内膜向内折叠形成嵴。', both: true },
  chloro: { name: '叶绿体', mem: 2, fn: '光合作用的场所，“养料制造车间”和“能量转换站”。内有基粒（类囊体堆叠）。', plant: true },
  vacuole: { name: '液泡', mem: 1, fn: '内有细胞液，调节植物细胞内的环境，使细胞保持坚挺。', plant: true },
  lyso: { name: '溶酶体', mem: 1, fn: '“消化车间”：含多种水解酶，分解衰老、损伤的细胞器，吞噬并杀死侵入的病毒或细菌。', animal: true },
  ribo: { name: '核糖体', mem: 0, fn: '“生产蛋白质的机器”。有的附着在内质网上，有的游离在细胞质基质中。（图中放大绘制）', both: true },
  centro: { name: '中心体', mem: 0, fn: '由两个互相垂直的中心粒及周围物质组成，与细胞的有丝分裂有关。见于动物和某些低等植物细胞。（图中放大绘制）', animal: true },
  vesicle: { name: '囊泡', mem: 1, fn: '在内质网、高尔基体和细胞膜之间运输物质。（图中放大绘制）', both: true },
};
const MEMCOL = { 2: '#2c5f8d', 1: '#2f7a58', 0: '#9a7230', '-1': '#7d8b93' };
const MEMNAME = { 2: '双层膜', 1: '单层膜', 0: '无膜', '-1': '非生物膜' };
// pulse-chase (3H-leucine) in guinea-pig pancreatic acinar cells, as quoted in the textbook's 思考·讨论
export const CHASE = [
  { f: 0.0, min: 0, where: '核糖体', note: '亮氨酸在附着于内质网的核糖体上连成肽链' },
  { f: 0.2, min: 3, where: '粗面内质网', note: '约 3 min：放射性出现在附有核糖体的内质网中' },
  { f: 0.42, min: null, span: '3–17 min', where: '囊泡', note: '内质网鼓出囊泡，包裹着蛋白质离开（实验没有给出这一步的时刻）' },
  { f: 0.55, min: 17, where: '高尔基体', note: '约 17 min：放射性出现在高尔基体中' },
  { f: 0.78, min: null, span: '17–117 min', where: '囊泡', note: '高尔基体加工后形成包裹蛋白质的囊泡（实验没有给出这一步的时刻）' },
  { f: 0.92, min: 117, where: '细胞膜', note: '约 117 min：放射性出现在靠近细胞膜的囊泡和细胞外' },
];

export function defaultState(o = {}) {
  return { kind: 'animal', sel: '', f: 0, playing: false, yaw: 0, view: { solid: 0, membrane: 0, focus: 0, path: 0 }, ...o };
}
export const liveMap = {
  kind: { get: (s) => s.kind, set: (v) => ({ kind: v, sel: '' }) },
  sel: { get: (s) => s.sel, set: (v) => ({ sel: v }) },
};
export function readouts(s) { const o = ORGANELLES[s.sel]; return o ? [['t', `结构 = ${o.name}`, ''], ['a', `膜 = ${MEMNAME[o.mem]}`, '']] : [['t', `细胞 = ${s.kind === 'plant' ? '植物细胞' : '动物细胞'}`, '']]; }
export const recordReady = (s) => !!s.sel;
export function recordRow(s) { const o = ORGANELLES[s.sel] || {}; return { kind: s.kind === 'plant' ? '植物' : '动物', name: o.name || '', mem: MEMNAME[o.mem] ?? '' }; }
const chaseAt = (f) => { let c = CHASE[0]; for (const k of CHASE) if (f >= k.f) c = k; return c; };

// ---------------------------------------------------------------- geometry (µm), deterministic
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
function build(kind) {
  const r = rng(kind === 'plant' ? 11 : 5), O = [];
  if (kind === 'animal') {
    const cell = { rx: 10.5, ry: 8.2, T: 7 };
    O.push({ id: 'nucleus', type: 'nucleus', x: -1.6, y: 0.4, z: 0, r: 3.1 });
    for (let k = 0; k < 3; k++) O.push({ id: 'rer', type: 'er', x: -1.6, y: 0.4, z: (k - 1) * 0.6, rr: 3.95 + k * 0.62, a0: -0.55, a1: 2.2 });
    O.push({ id: 'ser', type: 'ser', x: -4.2, y: -4.4, z: 0.8 });
    O.push({ id: 'golgi', type: 'golgi', x: 4.3, y: -2.7, z: 0.2, rot: 2.45 });
    O.push({ id: 'centro', type: 'centro', x: 2.5, y: 3.1, z: -0.5 });
    const spots = [[6.6, 2.4], [5.9, 5.0], [-6.4, 3.4], [-7.3, -1.0], [1.4, -5.6], [-2.6, 5.9], [7.6, -1.2], [-4.7, -6.0]];
    spots.forEach(([x, y], i) => O.push({ id: 'mito', type: 'mito', x, y, z: (r() - 0.5) * 5, len: 1.7 + r() * 0.8, w: 0.72, rot: r() * Math.PI }));
    [[3.5, 5.2], [-5.9, 0.9], [0.4, 6.4], [5.8, -5.0]].forEach(([x, y]) => O.push({ id: 'lyso', type: 'lyso', x, y, z: (r() - 0.5) * 4, r: 0.38 + r() * 0.14 }));
    for (let i = 0; i < 6; i++) O.push({ id: 'vesicle', type: 'vesicle', x: 5.6 + r() * 2.2, y: -3.8 + r() * 3, z: (r() - 0.5) * 2, r: 0.26 });
    for (let i = 0; i < 70; i++) { const a = r() * 6.283, d = 0.35 + r() * 0.6; const x = Math.cos(a) * cell.rx * d * 0.95, y = Math.sin(a) * cell.ry * d * 0.95; if (Math.hypot(x + 1.6, y - 0.4) < 6) continue; O.push({ id: 'ribo', type: 'ribo', x, y, z: (r() - 0.5) * 6 }); }
    return { cell, O };
  }
  const cell = { rx: 12.5, ry: 8.2, T: 7, box: true };
  O.push({ id: 'vacuole', type: 'vacuole', x: 1.2, y: 0.3, z: 0, rx: 7.2, ry: 4.9 });
  O.push({ id: 'nucleus', type: 'nucleus', x: -8.4, y: -3.6, z: 0, r: 2.4 });
  O.push({ id: 'rer', type: 'er', x: -8.4, y: -3.6, z: 0, rr: 3.0, a0: -0.2, a1: 1.5 });
  O.push({ id: 'golgi', type: 'golgi', x: -8.9, y: 3.9, z: 0.3, rot: -1.2 });
  [[-3.6, -6.9, 0.05], [3.4, -6.95, -0.05], [9.2, -5.6, 0.6], [10.6, 1.2, 1.45], [7.4, 6.9, 0.1], [0.4, 7.0, -0.05], [-5.4, 6.8, 0.15]].forEach(([x, y, rot]) => O.push({ id: 'chloro', type: 'chloro', x, y, z: (r() - 0.5) * 4, len: 3.4, w: 1.6, rot }));
  [[-10.4, 0.6], [-6.6, -0.4], [9.9, -2.4]].forEach(([x, y]) => O.push({ id: 'mito', type: 'mito', x, y, z: (r() - 0.5) * 4, len: 1.7, w: 0.7, rot: r() * 3 }));
  for (let i = 0; i < 40; i++) { const x = (r() - 0.5) * 2 * cell.rx * 0.92, y = (r() - 0.5) * 2 * cell.ry * 0.9; if (((x - 1.2) / 7.6) ** 2 + ((y - 0.3) / 5.3) ** 2 < 1) continue; O.push({ id: 'ribo', type: 'ribo', x, y, z: (r() - 0.5) * 5 }); }
  return { cell, O };
}
const GEOM = { animal: build('animal'), plant: build('plant') };

export function mount(host, store, { interactive = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'ko-canvas'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', '细胞结构图：点一个细胞器看它的结构和功能');
  host.appendChild(canvas);
  let ready = false;
  const plate = makePlate(canvas, () => ready && draw());
  const ctx = plate.ctx;
  const V = {}; VIEWS.forEach((k) => (V[k] = spring(store.get().view[k] || 0, { stiffness: 70, damping: 17, onChange: () => draw() })));
  const yawS = spring(store.get().yaw || 0, { stiffness: 120, damping: 22, onChange: () => draw() });
  const kindS = spring(store.get().kind === 'plant' ? 1 : 0, { stiffness: 90, damping: 20, onChange: () => draw() });
  let hover = '', drag = null, hits = [];

  function layout() {
    const w = plate.w, h = plate.h, cap = 58;
    const s = store.get(), G = GEOM[s.kind];
    const k = Math.max(0.5, Math.min((w - 40) / (G.cell.rx * 2 + 1.5), (h - cap - 40) / (G.cell.ry * 2 + 1.5)));
    return { w, h, k, cx: w / 2, cy: (h - cap) / 2 + 12, cap };
  }
  // µm → screen, with tilt (solid), yaw and the focus zoom
  function proj(L, x, y, z, zoomTo) {
    const s = store.get(), sol = smooth(V.solid.value), phi = sol * 0.95, yaw = yawS.value * sol;
    const xr = x * Math.cos(yaw) - y * Math.sin(yaw), yr = x * Math.sin(yaw) + y * Math.cos(yaw);
    let X = xr, Y = yr * Math.cos(phi) - z * sol * Math.sin(phi);
    let k = L.k;
    const f = smooth(V.focus.value);
    if (zoomTo && f > 0) { const zx = zoomTo.x * Math.cos(yaw) - zoomTo.y * Math.sin(yaw), zy = (zoomTo.x * Math.sin(yaw) + zoomTo.y * Math.cos(yaw)) * Math.cos(phi) - zoomTo.z * sol * Math.sin(phi); const Z = lerp(1, zoomTo.zoom, f); X = (X - zx * f) * Z; Y = (Y - zy * f) * Z; }
    return [L.cx + X * k, L.cy + Y * k, Math.cos(phi)];
  }

  function draw() {
    if (!ready || !plate.w) return;
    const s = store.get(), L = layout(), G = GEOM[s.kind];
    ctx.clearRect(0, 0, L.w, L.h);
    ctx.drawImage(paperTexture(Math.ceil(L.w), Math.ceil(L.h), SEM.paper), 0, 0, L.w, L.h);
    hits = [];
    const sel = s.sel, focusObj = sel ? G.O.find((o) => o.id === sel) : null;
    const zoomTo = focusObj ? { x: focusObj.x, y: focusObj.y, z: focusObj.z * smooth(V.solid.value), zoom: focusObj.type === 'nucleus' || focusObj.type === 'vacuole' ? 1.7 : focusObj.type === 'chloro' || focusObj.type === 'golgi' ? 2.6 : 3.2 } : null;
    const Pj = (x, y, z) => proj(L, x, y, z, zoomTo);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, L.w, L.h - L.cap); ctx.clip();
    cellBody(L, G, s, Pj);
    // organelles, back to front (depth along the view after the tilt)
    const sol = smooth(V.solid.value);
    const list = G.O.map((o) => ({ o, d: (o.y) * Math.sin(sol * 0.95) + o.z * sol * Math.cos(sol * 0.95) })).sort((a, b) => a.d - b.d);
    for (const { o } of list) organelle(L, o, s, Pj, sol);
    if (V.path.value > 0.01 && s.kind === 'animal') pathLayer(L, G, s, Pj);
    ctx.restore();
    scale(L, s);
    caption(L, s);
  }

  function colourOf(o, base) {
    const m = V.membrane.value; if (m < 0.01) return base;
    const c = MEMCOL[ORGANELLES[o.id]?.mem ?? 0];
    return m > 0.5 ? c : base;
  }
  function alphaFor(o, s) { const f = smooth(V.focus.value); return s.sel && o.id !== s.sel ? 1 - 0.55 * f : 1; }

  function cellBody(L, G, s, Pj) {
    const c = G.cell, sol = smooth(V.solid.value), T = c.T * sol;
    const outline = [];
    const n = 96;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      let x = Math.cos(a) * c.rx, y = Math.sin(a) * c.ry;
      if (c.box) { const sx = Math.sign(Math.cos(a)), sy = Math.sign(Math.sin(a)); const p = 6; x = sx * c.rx * Math.pow(Math.abs(Math.cos(a)), 2 / p); y = sy * c.ry * Math.pow(Math.abs(Math.sin(a)), 2 / p); }
      outline.push([x, y]);
    }
    // a thick slice: side wall from z = −T/2 to +T/2 (only when solid)
    if (sol > 0.02) {
      ctx.fillStyle = 'rgba(206,196,170,.55)';
      ctx.beginPath(); outline.forEach(([x, y], i) => { const p = Pj(x, y, -T / 2); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(29,36,34,.25)'; ctx.lineWidth = 1; ctx.stroke();
    }
    // the plane of the section (the top face of the slice when solid)
    const zTop = 0;
    ctx.beginPath(); outline.forEach(([x, y], i) => { const p = Pj(x, y, zTop); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.closePath();
    ctx.fillStyle = s.kind === 'plant' ? 'rgba(232,236,214,.9)' : 'rgba(240,233,218,.92)'; ctx.fill();
    if (c.box) { ctx.strokeStyle = colourOf({ id: 'wall' }, '#8f8a6c'); ctx.lineWidth = Math.max(3, L.k * 0.55); ctx.stroke(); }
    ctx.strokeStyle = colourOf({ id: 'membrane' }, SEM.ink); ctx.lineWidth = 1.6; ctx.stroke();
    const cp = Pj(c.rx * 0.98, -c.ry * 0.3, 0);
    hits.push({ id: c.box ? 'wall' : 'membrane', x: cp[0], y: cp[1], r: 12 });
  }

  function organelle(L, o, s, Pj, sol) {
    const info = ORGANELLES[o.id];
    const z = o.z * sol, p = Pj(o.x, o.y, z), squash = p[2];
    const on = s.sel === o.id || hover === o.id;
    ctx.save(); ctx.globalAlpha = alphaFor(o, s);
    const ink = on ? SEM.v : SEM.ink;
    const zf = s.sel && smooth(V.focus.value) ? (() => { const a = Pj(0, 0, 0), b = Pj(1, 0, 0); return Math.hypot(b[0] - a[0], b[1] - a[1]) / L.k; })() : 1;
    const K = L.k * zf;
    if (K < 3 || plate.w < 120) { ctx.restore(); return; } // not laid out yet
    ctx.translate(p[0], p[1]);
    if (o.type === 'nucleus') {
      const R = o.r * K;
      ctx.scale(1, lerp(squash, 1, sol)); // a sphere: round again when seen in depth
      const g = ctx.createRadialGradient(-R * 0.35 * sol, -R * 0.4 * sol, Math.abs(R) * 0.1, 0, 0, Math.abs(R));
      g.addColorStop(0, colourOf(o, '#d9cfe0')); g.addColorStop(1, colourOf(o, sol > 0.3 ? '#a99bb8' : '#cdbfd6'));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(0, 0, R - Math.max(2, K * 0.12), 0, Math.PI * 2); ctx.stroke(); // double envelope
      ctx.fillStyle = '#fbf7ec'; for (let i = 0; i < 10; i++) { const a = i * 0.63 + 0.2; ctx.beginPath(); ctx.arc(Math.cos(a) * (R - K * 0.06), Math.sin(a) * (R - K * 0.06), Math.max(1.2, K * 0.09), 0, Math.PI * 2); ctx.fill(); } // pores
      ctx.fillStyle = 'rgba(92,70,110,.55)'; ctx.beginPath(); ctx.arc(R * 0.18, -R * 0.1, R * 0.3, 0, Math.PI * 2); ctx.fill(); // nucleolus
      ctx.fillStyle = 'rgba(92,70,110,.25)'; for (let i = 0; i < 26; i++) { const a = i * 2.4, d = (i % 7) / 7 * R * 0.75; ctx.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1.6, 1.6); } // chromatin
      hits.push({ id: o.id, x: p[0], y: p[1], r: R * 0.8 });
    } else if (o.type === 'er') {
      ctx.translate(-p[0], -p[1]);
      const c = Pj(o.x, o.y, z), R = o.rr * K;
      ctx.translate(c[0], c[1]); ctx.scale(1, squash);
      ctx.strokeStyle = colourOf(o, '#5e8a74'); ctx.lineWidth = Math.max(2.2, K * 0.26);
      ctx.beginPath(); ctx.arc(0, 0, R, o.a0, o.a1); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,233,218,.95)'; ctx.lineWidth = Math.max(0.8, K * 0.1); ctx.beginPath(); ctx.arc(0, 0, R, o.a0, o.a1); ctx.stroke(); // lumen
      ctx.fillStyle = colourOf({ id: 'ribo' }, '#6b4f2a'); // bound ribosomes
      for (let a = o.a0; a < o.a1; a += 0.09) for (const side of [-1, 1]) { const rr = R + side * Math.max(1.6, K * 0.17); ctx.beginPath(); ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, Math.max(0.9, K * 0.06), 0, Math.PI * 2); ctx.fill(); }
      const m = (o.a0 + o.a1) / 2; hits.push({ id: o.id, x: c[0] + Math.cos(m) * R, y: c[1] + Math.sin(m) * R * squash, r: 12 });
    } else if (o.type === 'ser') {
      ctx.scale(1, squash); ctx.strokeStyle = colourOf(o, '#7fa08c'); ctx.lineWidth = Math.max(1.6, K * 0.16); ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) { ctx.beginPath(); for (let t = 0; t <= 1.001; t += 0.1) { const x = (t - 0.5) * 3.2 * K, y = (i - 2) * 0.55 * K + Math.sin(t * 9 + i) * 0.22 * K; t ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); }
      hits.push({ id: o.id, x: p[0], y: p[1], r: 1.8 * K });
    } else if (o.type === 'golgi') {
      ctx.scale(1, squash); ctx.rotate(o.rot); ctx.strokeStyle = colourOf(o, '#b07a3c'); ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) { const R = (2.2 + i * 0.42) * K; ctx.lineWidth = Math.max(2, K * 0.24); ctx.beginPath(); ctx.arc(0, -R + 1.4 * K, R, Math.PI / 2 - 0.45 + i * 0.03, Math.PI / 2 + 0.45 - i * 0.03); ctx.stroke(); }
      hits.push({ id: o.id, x: p[0], y: p[1], r: 1.6 * K });
    } else if (o.type === 'mito' || o.type === 'chloro') {
      ctx.scale(1, squash); ctx.rotate(o.rot);
      const Lh = (o.len / 2) * K, W = (o.w / 2) * K;
      const g = ctx.createLinearGradient(0, -W, 0, W);
      const base = o.type === 'mito' ? '#e2b48f' : '#9fbf7a', dark = o.type === 'mito' ? '#c98d63' : '#6e9a52';
      g.addColorStop(0, colourOf(o, sol > 0.2 ? base : base)); g.addColorStop(1, colourOf(o, sol > 0.2 ? dark : base));
      ctx.fillStyle = g; capsule(Lh, W); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.lineWidth = 0.7; ctx.save(); capsule(Lh - Math.max(1.2, K * 0.08), W - Math.max(1.2, K * 0.08)); ctx.stroke(); ctx.clip();
      if (o.type === 'mito') { ctx.strokeStyle = colourOf(o, '#9a5f3a'); for (let x = -Lh + W * 0.6; x < Lh - W * 0.4; x += Math.max(4, K * 0.32)) { ctx.beginPath(); ctx.moveTo(x, -W); ctx.lineTo(x + W * 0.25, W * 0.25); ctx.stroke(); } } // cristae
      else { ctx.fillStyle = colourOf(o, '#4f7a3c'); for (let x = -Lh * 0.7; x <= Lh * 0.71; x += Lh * 0.35) for (let q = 0; q < 3; q++) ctx.fillRect(x - K * 0.18, -W * 0.45 + q * W * 0.32, K * 0.36, Math.max(1, W * 0.18)); } // grana
      ctx.restore();
      hits.push({ id: o.id, x: p[0], y: p[1], r: Math.max(W, Lh) * 0.9 });
    } else if (o.type === 'vacuole') {
      ctx.scale(1, squash); ctx.fillStyle = colourOf(o, 'rgba(196,214,224,.75)'); ctx.beginPath(); ctx.ellipse(0, 0, o.rx * K, o.ry * K, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1.1; ctx.stroke();
      hits.push({ id: o.id, x: p[0], y: p[1], r: o.ry * K * 0.8 });
    } else if (o.type === 'lyso' || o.type === 'vesicle') {
      const R = Math.max(o.type === 'lyso' ? 3.2 : 2.2, o.r * K);
      ctx.fillStyle = colourOf(o, o.type === 'lyso' ? '#8a6a7a' : 'rgba(176,122,60,.35)'); ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 0.9; ctx.stroke();
      hits.push({ id: o.id, x: p[0], y: p[1], r: Math.max(8, R) });
    } else if (o.type === 'ribo') {
      ctx.fillStyle = colourOf(o, '#6b4f2a'); ctx.beginPath(); ctx.arc(0, 0, Math.max(1.1, K * 0.075), 0, Math.PI * 2); ctx.fill();
      hits.push({ id: o.id, x: p[0], y: p[1], r: 5 });
    } else if (o.type === 'centro') {
      ctx.scale(1, squash); ctx.fillStyle = colourOf(o, '#9a7230'); const a = 0.3 * K, b = 0.85 * K;
      ctx.fillRect(-b / 2, -a / 2, b, a); ctx.fillRect(b * 0.15 - a / 2, a * 0.2, a, b);
      ctx.strokeStyle = 'rgba(154,114,48,.25)'; ctx.beginPath(); ctx.arc(b * 0.1, b * 0.3, b * 0.95, 0, Math.PI * 2); ctx.stroke();
      hits.push({ id: o.id, x: p[0], y: p[1], r: Math.max(10, b) });
    }
    ctx.restore();
    if (on && info && o.type !== 'ribo') label(p, info.name);
  }
  function capsule(h, w) { ctx.beginPath(); ctx.moveTo(-h + w, -w); ctx.lineTo(h - w, -w); ctx.arc(h - w, 0, w, -Math.PI / 2, Math.PI / 2); ctx.lineTo(-h + w, w); ctx.arc(-h + w, 0, w, Math.PI / 2, Math.PI * 1.5); ctx.closePath(); }
  function label(p, txt) {
    ctx.save(); ctx.font = font(12.5, { family: 'serif', weight: 600 }); const w = ctx.measureText(txt).width;
    const x = Math.min(p[0] + 12, plate.w - w - 10), y = Math.max(16, p[1] - 14);
    ctx.fillStyle = 'rgba(251,247,236,.9)'; ctx.fillRect(x - 3, y - 11, w + 6, 16); ctx.fillStyle = SEM.v; ctx.fillText(txt, x, y + 1); ctx.restore();
  }

  // the secretory path: one protein, one route, with the experiment's clock
  function pathLayer(L, G, s, Pj) {
    const f = s.f || 0, a = V.path.value, sol = smooth(V.solid.value);
    const er = G.O.find((o) => o.id === 'rer'), go = G.O.find((o) => o.id === 'golgi'), c = G.cell;
    const ang = 0.15;
    const at = (o, r, t) => [o.x + Math.cos(t) * r, o.y + Math.sin(t) * r];
    const route = [at(er, er.rr + 0.35, ang), at(er, er.rr, ang), at(er, er.rr, ang + 0.55), at(er, er.rr + 0.9, ang + 0.62), [go.x - 1.4, go.y + 0.8], [go.x, go.y], [go.x + 1.6, go.y - 0.2], [c.rx * 0.82, -c.ry * 0.25], [c.rx * 0.99, -c.ry * 0.28], [c.rx * 1.12, -c.ry * 0.3]];
    const stops = [0, 0.12, 0.3, 0.42, 0.5, 0.58, 0.74, 0.88, 0.94, 1];
    let i = 0; while (i < stops.length - 2 && f > stops[i + 1]) i++;
    const t = smooth(clamp((f - stops[i]) / (stops[i + 1] - stops[i]), 0, 1));
    const q = [lerp(route[i][0], route[i + 1][0], t), lerp(route[i][1], route[i + 1][1], t)];
    ctx.save(); ctx.globalAlpha = a;
    // the route, faint
    ctx.strokeStyle = 'rgba(184,70,43,.35)'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1.2; ctx.beginPath();
    route.forEach((r, k) => { const p = Pj(r[0], r[1], 0.3 * sol); k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.stroke(); ctx.setLineDash([]);
    // the carrier: a vesicle membrane around the protein between ER and Golgi and from Golgi to membrane
    const p = Pj(q[0], q[1], 0.3 * sol);
    const inVesicle = (f > 0.42 && f < 0.5) || (f > 0.74 && f < 0.94);
    if (inVesicle) { ctx.fillStyle = 'rgba(47,122,88,.18)'; ctx.strokeStyle = SEM.a; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(5, L.k * 0.42), 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = SEM.v; ctx.beginPath(); ctx.arc(p[0], p[1], 3.4, 0, Math.PI * 2); ctx.fill();
    // energy: mitochondria pulse while the protein is moved and processed
    const pulse = 0.5 + 0.5 * Math.sin(f * 60);
    for (const m of G.O.filter((o) => o.id === 'mito')) { const mp = Pj(m.x, m.y, m.z * sol); ctx.strokeStyle = `rgba(184,70,43,${0.15 + 0.25 * pulse})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(mp[0], mp[1], L.k * 1.25, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }

  function scale(L, s) {
    // scale bar: 5 µm at the current zoom
    const a = proj(L, 0, 0, 0, null), b = proj(L, 5, 0, 0, null), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (V.focus.value > 0.3 || V.solid.value > 0.3) return;
    const x = 18, y = L.h - L.cap - 12;
    ctx.save(); ctx.strokeStyle = SEM.ink; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.stroke();
    ctx.font = font(10, { family: 'sans' }); ctx.fillStyle = SEM.graphite; ctx.fillText('5 µm', x + len + 6, y + 3.5); ctx.restore();
  }
  function caption(L, s) {
    const y = L.h - L.cap;
    ctx.save(); ctx.fillStyle = 'rgba(29,36,34,.08)'; ctx.fillRect(0, y, L.w, 1);
    ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    const o = ORGANELLES[s.sel];
    if (V.path.value > 0.5 && s.kind === 'animal') {
      const c = chaseAt(s.f || 0);
      ctx.font = font(13, { family: 'serif', weight: 600 }); ctx.fillStyle = SEM.v; ctx.fillText(`${c.min ? `约 ${c.min} min · ` : c.span ? `${c.span} 之间 · ` : ''}${c.where}`, 14, y + 8);
      ctx.font = font(12, { family: 'serif' }); ctx.fillStyle = SEM.ink; wrap(c.note, 14, y + 28, L.w - 28, 16);
    } else if (o) {
      ctx.font = font(13.5, { family: 'serif', weight: 600 }); ctx.fillStyle = SEM.v; ctx.fillText(o.name, 14, y + 7);
      const w = ctx.measureText(o.name).width; ctx.font = font(11, { family: 'sans' }); ctx.fillStyle = MEMCOL[o.mem]; ctx.fillText(MEMNAME[o.mem], 22 + w, y + 9);
      ctx.font = font(12, { family: 'serif' }); ctx.fillStyle = SEM.ink; wrap(o.fn, 14, y + 26, L.w - 28, 15.5);
    } else if (V.membrane.value > 0.5) {
      ctx.font = font(12, { family: 'sans' }); let x = 14;
      for (const m of [2, 1, 0]) { ctx.fillStyle = MEMCOL[m]; ctx.fillRect(x, y + 12, 10, 10); ctx.fillStyle = SEM.ink; ctx.fillText(MEMNAME[m], x + 14, y + 10); x += 84; }
      ctx.fillStyle = SEM.graphite; ctx.fillText('细胞膜、核膜和细胞器膜共同构成生物膜系统', 14, y + 32);
    } else {
      ctx.font = font(12, { family: 'serif' }); ctx.fillStyle = SEM.graphite;
      wrap(`${s.kind === 'plant' ? '植物细胞（示意）' : '动物细胞（示意）'}：点一个细胞器，看它的结构与功能。核糖体、囊泡、中心体放大绘制，其余大致按比例。`, 14, y + 10, L.w - 28, 16);
    }
    ctx.restore();
  }
  function wrap(t, x, y, w, lh) { let line = ''; for (const ch of t) { if (ctx.measureText(line + ch).width > w) { ctx.fillText(line, x, y); y += lh; line = ch; } else line += ch; } if (line) ctx.fillText(line, x, y); }

  // ---------------- pointer: pick an organelle; drag to turn the thick slice
  function local(e) { const r = canvas.getBoundingClientRect(), zf = plate.zoom || 1; return [(e.clientX - r.left) / zf, (e.clientY - r.top) / zf]; }
  function pick(x, y) {
    let best = null, bd = Infinity;
    for (const h of hits) { const d = Math.hypot(h.x - x, h.y - y) / h.r; if (d < 1 && d < bd) { bd = d; best = h; } }
    // the small things win when they are under the finger (ribosomes over the cytoplasm)
    return best ? best.id : '';
  }
  if (interactive) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => {
      const [x, y] = local(e); e.preventDefault(); canvas.setPointerCapture(e.pointerId);
      drag = { x, y, yaw: store.get().yaw || 0, moved: false };
    });
    canvas.addEventListener('pointermove', (e) => {
      const [x, y] = local(e);
      if (drag) {
        if (Math.hypot(x - drag.x, y - drag.y) > 6) drag.moved = true;
        if (drag.moved && V.solid.value > 0.4) store.set({ yaw: clamp(drag.yaw + (x - drag.x) * 0.008, -1.2, 1.2) });
        return;
      }
      const h = pick(x, y); if (h !== hover) { hover = h; canvas.style.cursor = h ? 'pointer' : V.solid.value > 0.4 ? 'ew-resize' : 'default'; draw(); }
    });
    canvas.addEventListener('pointerup', (e) => {
      if (drag && !drag.moved) { const [x, y] = local(e), id = pick(x, y), s = store.get(); store.set({ sel: id === s.sel ? '' : id }); }
      drag = null;
    });
    canvas.addEventListener('pointercancel', () => { drag = null; });
    canvas.addEventListener('pointerleave', () => { if (hover) { hover = ''; draw(); } });
  }

  // ---------------- the secretory timeline (transport bar)
  let stop = null;
  function play() {
    let f = (store.get().f || 0) >= 0.999 ? 0 : store.get().f || 0;
    store.set({ playing: true, ended: false, view: { ...store.get().view, path: 1 } });
    stop && stop();
    stop = tick((dt) => {
      if (!store.get().playing) return false;
      f = Math.min(1, f + (dt * motion.scale) / 9);
      store.set({ f });
      if (f >= 1) { store.set({ playing: false, ended: true }); return false; }
      return true;
    });
  }
  const unsub = store.subscribe((s, ch) => {
    if (ch.includes('view')) VIEWS.forEach((k) => V[k].to(s.view[k] || 0));
    if (ch.includes('yaw')) yawS.to(s.yaw || 0);
    if (ch.includes('kind')) kindS.to(s.kind === 'plant' ? 1 : 0);
    if (ch.includes('sel') && s.view.focus && s.sel) { V.focus.set(0); V.focus.to(1); } // re-zoom from the whole cell to the new organelle
    draw();
  });
  ready = true;
  VIEWS.forEach((k) => V[k].set(store.get().view[k] || 0));
  draw();
  return {
    canvas, draw,
    resize: () => { plate.fit(); draw(); },
    dispose() { unsub(); stop && stop(); plate.dispose(); canvas.remove(); },
    play, pause: () => store.set({ playing: false }), toggle: () => (store.get().playing ? store.set({ playing: false }) : play()),
    stepFrame: (d) => { const f = clamp((store.get().f || 0) + d * 0.04, 0, 1); store.set({ playing: false, f, view: { ...store.get().view, path: 1 } }); },
    scrub: { get: (s) => s.f || 0, set: (f, s) => ({ f, view: { ...s.view, path: 1 } }), label: (s) => { const c = chaseAt(s.f || 0); return c.min ? `${c.min} min` : c.span || '0 min'; } },
  };
}
