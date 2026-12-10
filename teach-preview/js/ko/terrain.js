// Contour lines & landforms · Knowledge Object.
//
// One elevation field (terrain-model.js), several readings of it — never separate pictures:
//   map      contour lines seen from above (what the textbook prints)
//   tilt     the same map leaning back, as if you stood south of it
//   rise     every contour line rises to its own elevation (an exploded view: the map was horizontal slices)
//   surface  the slices close into the ground they were cut from; the lines stay on it as isolines
//   profile  a section line A–B: its curtain stands up in 3D, then the same samples fall into the profile chart
// Contours are cut on the mesh grid cell by cell, so lines and ground are drawn in one back-to-front pass and a
// hill hides the lines behind it.
import { SEM, makePlate, paperTexture, font, lerp, clamp, smooth, seg } from '../core/plate.js';
import { spring, tick, motion } from '../core/clock.js';
import { height, landmarks, profile as section, slopeDeg, spacingM, SIZE_KM, INTERVAL, ZMIN, ZMAX } from './terrain-model.js';

export const meta = { id: 'terrain', title: '等高线与地形', representations: ['map', 'tilt', 'rise', 'surface', 'profile'] };
const VIEWS = ['tilt', 'rise', 'surface', 'profile', 'labels'];
const MARK_NAMES = { peakA: '山峰', peakB: '山峰', saddle: '鞍部', ridge: '山脊', valley: '山谷', steep: '陡坡', gentle: '缓坡' };
const QUIZ = { ridge: '①', valley: '②', saddle: '③', steep: '④', gentle: '⑤' };

export function defaultState(o = {}) {
  return { A: [0.18, 0.47], B: [0.9, 0.28], yaw: -0.32, exag: 5, mark: '', quiz: false, f: 0, playing: false, view: { tilt: 0, rise: 0, surface: 0, profile: 0, labels: 1 }, ...o };
}
export const liveMap = {
  exag: { get: (s) => s.exag, set: (v) => ({ exag: clamp(Math.round(v), 1, 10) }), fmt: (v) => v.toFixed(0) },
  yaw: { get: (s) => (s.yaw * 180) / Math.PI, set: (v) => ({ yaw: (clamp(v, -60, 60) * Math.PI) / 180 }), fmt: (v) => v.toFixed(0) },
  mark: { get: (s) => s.mark, set: (v) => ({ mark: v }) },
};
// the timeline on the page: one slider walks through map → tilt → rise → ground
const fromF = (f) => ({ tilt: smooth(seg(f, 0, 0.3)), rise: smooth(seg(f, 0.2, 0.62)), surface: smooth(seg(f, 0.58, 1)) });

export function recordReady(s) { return true; }
export function recordRow(s) {
  const P = section(s.A, s.B, 160), zs = P.map((p) => p.z);
  return { L: P.at(-1).d, zA: P[0].z, zB: P.at(-1).z, zmax: Math.max(...zs), zmin: Math.min(...zs), vis: visibleAB(s) ? '看得见' : '被挡住' };
}
function visibleAB(s) { const P = section(s.A, s.B, 200), a = P[0].z + 1.6, b = P.at(-1).z + 1.6; return P.every((p, i) => p.z <= a + (b - a) * (i / (P.length - 1)) + 0.01); }
export function readouts(s) { const P = section(s.A, s.B, 160); // written as "名称 = 值": the panel then shows no physics glyph (x, t, a mean position, time, acceleration elsewhere)
  return [['x', `剖面长 = ${P.at(-1).d.toFixed(2)} km`, ''], ['t', `A 海拔 = ${P[0].z.toFixed(0)} m`, ''], ['t', `B 海拔 = ${P.at(-1).z.toFixed(0)} m`, ''], ['a', `通视 = ${visibleAB(s) ? 'A、B 互相看得见' : 'A、B 之间被挡住'}`, '']]; }

// ---------------------------------------------------------------- precomputed field on the mesh grid
const N = 64;
const Z = new Float32Array((N + 1) * (N + 1));
for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) Z[j * (N + 1) + i] = height(i / N, j / N);
const LEVELS = []; for (let L = ZMIN + INTERVAL; L < ZMAX; L += INTERVAL) LEVELS.push(L);
// per cell: contour segments [level, u0, v0, u1, v1]
const CELL = [];
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const a = Z[j * (N + 1) + i], b = Z[j * (N + 1) + i + 1], c = Z[(j + 1) * (N + 1) + i + 1], d = Z[(j + 1) * (N + 1) + i];
  const segs = [], s = 1 / N, u0 = i * s, v0 = j * s;
  for (const L of LEVELS) {
    const k = (a > L) | ((b > L) << 1) | ((c > L) << 2) | ((d > L) << 3);
    if (k === 0 || k === 15) continue;
    const e = { t: [u0 + s * (L - a) / (b - a), v0], r: [u0 + s, v0 + s * (L - b) / (c - b)], b: [u0 + s * (L - d) / (c - d), v0 + s], l: [u0, v0 + s * (L - a) / (d - a)] };
    const T = { 1: ['l', 't'], 2: ['t', 'r'], 3: ['l', 'r'], 4: ['r', 'b'], 6: ['t', 'b'], 7: ['l', 'b'], 8: ['b', 'l'], 9: ['b', 't'], 11: ['b', 'r'], 12: ['r', 'l'], 13: ['r', 't'], 14: ['t', 'l'] };
    const pairs = k === 5 ? [['l', 't'], ['r', 'b']] : k === 10 ? [['t', 'r'], ['b', 'l']] : [T[k]];
    for (const [p, q] of pairs) segs.push([L, e[p][0], e[p][1], e[q][0], e[q][1]]);
  }
  // shading: normal from the field (true scale × exaggeration applied at draw time)
  CELL.push({ i, j, segs, z: (a + b + c + d) / 4, gu: ((b + c) - (a + d)) / 2, gv: ((d + c) - (a + b)) / 2 });
}
const RAMP = [[100, [205, 210, 172]], [300, [218, 211, 163]], [500, [212, 189, 140]], [700, [194, 158, 116]], [900, [168, 132, 104]]];
function tint(z) { let k = 0; while (k < RAMP.length - 2 && z > RAMP[k + 1][0]) k++; const [z0, c0] = RAMP[k], [z1, c1] = RAMP[k + 1], t = clamp((z - z0) / (z1 - z0), 0, 1); return c0.map((c, n) => c + (c1[n] - c) * t); }

export function mount(host, store, { interactive = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'ko-canvas'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', '等高线地形图：可以立起、升起、连成地面，并在 A、B 两点之间作剖面');
  host.appendChild(canvas);
  let ready = false;
  const plate = makePlate(canvas, () => ready && draw());
  const ctx = plate.ctx;
  const V = {}; VIEWS.forEach((k) => (V[k] = spring(store.get().view[k] ?? (k === 'labels' ? 1 : 0), { stiffness: 70, damping: 17, onChange: () => draw() })));
  const yawS = spring(store.get().yaw, { stiffness: 120, damping: 22, onChange: () => draw() });
  let hover = null, drag = null;

  function layout() {
    const w = plate.w, h = plate.h, pr = smooth(V.profile.value);
    const chartH = pr * Math.min(h * 0.34, 170);
    const top = 30, bottom = 22 + chartH;
    const S = Math.min(w * 0.86, (h - top - bottom) * 1.05);
    const cx = w / 2, cy = top + (h - top - bottom) / 2 + 6;
    return { w, h, S, cx, cy, chart: { x: 46, y: h - chartH - 6, w: w - 70, h: Math.max(0, chartH - 30) }, pr };
  }
  // map (u, v, elevation) → screen
  function P(L, u, v, z, rise) {
    const s = store.get(), phi = V.tilt.value * 1.0, yaw = yawS.value * V.tilt.value;
    const x = u - 0.5, y = v - 0.5;
    const xr = x * Math.cos(yaw) - y * Math.sin(yaw), yr = x * Math.sin(yaw) + y * Math.cos(yaw);
    const zn = ((z - ZMIN) / (SIZE_KM * 1000)) * s.exag * (rise ?? 1);
    // a little shrink when tilted so the raised ground stays inside the plate
    const k = L.S * (1 - 0.14 * V.tilt.value);
    return [L.cx + xr * k, L.cy + yr * k * Math.cos(phi) - zn * k * Math.sin(phi) + 0.12 * k * V.tilt.value * V.rise.value, yr];
  }

  function draw() {
    if (!ready || !plate.w) return;
    const s = store.get(), L = layout();
    ctx.clearRect(0, 0, L.w, L.h);
    ctx.drawImage(paperTexture(Math.ceil(L.w), Math.ceil(L.h), SEM.paper), 0, 0, L.w, L.h);
    const rise = V.rise.value, surf = V.surface.value, tilt = V.tilt.value;
    // the printed map stays where it was: the hill grows out of it
    if (rise > 0.01 || tilt > 0.01) {
      ctx.save(); ctx.globalAlpha = 0.28 * Math.min(1, rise * 2 + tilt);
      const c = [P(L, 0, 0, ZMIN, 0), P(L, 1, 0, ZMIN, 0), P(L, 1, 1, ZMIN, 0), P(L, 0, 1, ZMIN, 0)];
      ctx.strokeStyle = SEM.graphite; ctx.lineWidth = 0.8; ctx.beginPath(); c.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.stroke();
      ctx.strokeStyle = '#6b5639'; ctx.lineWidth = 0.6; ctx.beginPath();
      for (const cell of CELL) for (const g of cell.segs) { const a = P(L, g[1], g[2], ZMIN, 0), b = P(L, g[3], g[4], ZMIN, 0); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      ctx.stroke(); ctx.restore();
    }
    // ground and lifted lines, back to front
    const order = CELL.map((c) => [c, P(L, (c.i + 0.5) / N, (c.j + 0.5) / N, ZMIN, 0)[2]]).sort((a, b) => a[1] - b[1]);
    const lx = -0.55, ly = -0.65, lz = 0.52; // light from the north-west, as on printed relief maps
    for (const [c] of order) {
      if (surf > 0.01) {
        const i = c.i, j = c.j, z = (ii, jj) => Z[jj * (N + 1) + ii];
        const q = [P(L, i / N, j / N, z(i, j), rise), P(L, (i + 1) / N, j / N, z(i + 1, j), rise), P(L, (i + 1) / N, (j + 1) / N, z(i + 1, j + 1), rise), P(L, i / N, (j + 1) / N, z(i, j + 1), rise)];
        const k = s.exag / (SIZE_KM * 1000 / N) * rise, nx = -c.gu * k, ny = -c.gv * k, nl = Math.hypot(nx, ny, 1);
        const lam = clamp((nx * lx + ny * ly + lz) / nl / Math.hypot(lx, ly, lz), 0, 1);
        const col = tint(c.z), sh = 0.62 + 0.5 * lam;
        ctx.fillStyle = `rgba(${col.map((v) => Math.round(Math.min(255, v * sh))).join(',')},${surf})`;
        ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.6;
        ctx.beginPath(); q.forEach((p, n) => (n ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      for (const g of c.segs) {
        const idx = g[0] % 500 === 0;
        const a = P(L, g[1], g[2], g[0], rise), b = P(L, g[3], g[4], g[0], rise);
        ctx.strokeStyle = idx ? '#3a2c1c' : '#6b5639'; ctx.lineWidth = idx ? 1.3 : 0.75;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
    }
    if (tilt < 0.5 && rise < 0.5) levelLabels(L, 1 - Math.max(tilt, rise) * 2);
    marks(L, s);
    if (V.profile.value > 0.01) profileLayer(L, s);
    chrome(L, s);
  }

  function levelLabels(L, a) {
    ctx.save(); ctx.globalAlpha = a; ctx.font = font(9.5, { family: 'sans' }); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // a few labels on index-ish lines, placed along a transect west of A where lines are well spaced
    for (const [u, v] of [[0.08, 0.40], [0.15, 0.40], [0.205, 0.405], [0.25, 0.41], [0.86, 0.5], [0.66, 0.85]]) {
      const z = Math.round(height(u, v) / 100) * 100; if (z <= ZMIN || z >= ZMAX) continue;
      const p = P(L, u, v, z, 0);
      ctx.fillStyle = 'rgba(243,240,231,.9)'; ctx.fillRect(p[0] - 11, p[1] - 6, 22, 12); ctx.fillStyle = '#5d4b33'; ctx.fillText(z, p[0], p[1]);
    }
    ctx.restore();
  }

  function markPos(L, k, s) { const m = landmarks()[k]; return P(L, m[0], m[1], height(m[0], m[1]), V.rise.value); }
  function marks(L, s) {
    const lab = V.labels.value; if (lab < 0.02 && !s.mark) return;
    const M = landmarks();
    ctx.save();
    for (const k of Object.keys(M)) {
      if (s.quiz && !QUIZ[k] && !k.startsWith('peak')) continue;
      const p = markPos(L, k, s), on = s.mark === k || hover === k;
      ctx.globalAlpha = Math.max(lab, on ? 1 : 0);
      const name = s.quiz && QUIZ[k] ? QUIZ[k] : MARK_NAMES[k] + (k === 'peakA' ? ' A' : k === 'peakB' ? ' B' : '');
      ctx.fillStyle = on ? SEM.v : SEM.ink;
      if (k.startsWith('peak')) { ctx.beginPath(); ctx.moveTo(p[0], p[1] - 5); ctx.lineTo(p[0] + 4.5, p[1] + 3); ctx.lineTo(p[0] - 4.5, p[1] + 3); ctx.closePath(); ctx.fill(); }
      else { ctx.beginPath(); ctx.arc(p[0], p[1], on ? 4 : 2.8, 0, Math.PI * 2); ctx.fill(); }
      if (on) { ctx.strokeStyle = SEM.v; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(p[0], p[1], 10, 0, Math.PI * 2); ctx.stroke(); }
      ctx.font = font(on ? 13 : 11.5, { family: 'serif', weight: on ? 600 : 400 });
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const tx = p[0] + 8, ty = p[1] - 9;
      ctx.fillStyle = 'rgba(243,240,231,.82)'; const w = ctx.measureText(name).width; ctx.fillRect(tx - 2, ty - 8, w + 4, 16);
      ctx.fillStyle = on ? SEM.v : SEM.ink; ctx.fillText(name, tx, ty);
    }
    ctx.restore();
  }

  function profileLayer(L, s) {
    const pr = V.profile.value, fall = smooth(seg(pr, 0.35, 1));
    const S = section(s.A, s.B, 120), C = L.chart, Lkm = S.at(-1).d;
    const cx = (d) => C.x + (d / Math.max(Lkm, 1e-6)) * C.w, cy = (z) => C.y + C.h - ((z - ZMIN) / (ZMAX - ZMIN)) * C.h;
    // the curtain: the vertical slice under the line A–B, in the same projection as the ground
    ctx.save();
    if (V.tilt.value > 0.05 && pr < 0.999) {
      ctx.globalAlpha = 0.55 * (1 - fall) * Math.min(1, V.tilt.value * 2);
      ctx.fillStyle = 'rgba(184,70,43,.22)'; ctx.beginPath();
      S.forEach((p, i) => { const q = P(L, p.u, p.v, p.z, V.rise.value); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
      for (let i = S.length - 1; i >= 0; i--) { const q = P(L, S[i].u, S[i].v, ZMIN, 0); ctx.lineTo(q[0], q[1]); }
      ctx.closePath(); ctx.fill(); ctx.restore(); ctx.save();
    }
    // the section line on the ground (always) and its handles
    ctx.strokeStyle = SEM.v; ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]); ctx.beginPath();
    S.forEach((p, i) => { const q = P(L, p.u, p.v, p.z, V.rise.value); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke(); ctx.setLineDash([]);
    for (const [k, pt] of [['A', s.A], ['B', s.B]]) {
      const q = P(L, pt[0], pt[1], height(...pt), V.rise.value);
      ctx.fillStyle = '#fbf7ec'; ctx.strokeStyle = SEM.v; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = SEM.v; ctx.font = font(10, { family: 'sans', weight: 700 }); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(k, q[0], q[1] + 0.5);
    }
    if (C.h > 8) {
      // axes
      ctx.globalAlpha = Math.min(1, pr * 1.6);
      ctx.strokeStyle = SEM.faint; ctx.lineWidth = 1; ctx.font = font(9, { family: 'sans' }); ctx.fillStyle = SEM.graphite; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (let z = 100; z <= 900; z += 200) { ctx.beginPath(); ctx.moveTo(C.x, cy(z)); ctx.lineTo(C.x + C.w, cy(z)); ctx.stroke(); ctx.fillText(`${z}`, C.x - 4, cy(z)); }
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      const step = Lkm > 6 ? 2 : Lkm > 2.5 ? 1 : 0.5;
      for (let d = 0; d <= Lkm + 1e-9; d += step) ctx.fillText(`${d % 1 ? d.toFixed(1) : d}`, cx(d), C.y + C.h + 3);
      ctx.textAlign = 'left'; ctx.fillText('km', C.x + C.w + 4, C.y + C.h + 3);
      ctx.textBaseline = 'bottom'; ctx.fillText('海拔 / m', C.x - 30, C.y - 3);
      const vx = (C.h / (ZMAX - ZMIN)) / (C.w / (Lkm * 1000));
      ctx.textAlign = 'right'; ctx.fillText(`垂直比例尺放大约 ${vx.toFixed(0)} 倍`, C.x + C.w, C.y - 3);
      ctx.globalAlpha = 1;
    }
    // the same samples, from the curtain's top edge down into the chart
    ctx.strokeStyle = SEM.v; ctx.lineWidth = 2; ctx.beginPath();
    const pts = S.map((p) => { const a = P(L, p.u, p.v, p.z, V.rise.value), b = [cx(p.d), cy(p.z)]; return [lerp(a[0], b[0], fall), lerp(a[1], b[1], fall)]; });
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
    if (fall > 0.98 && C.h > 8) {
      ctx.fillStyle = 'rgba(184,70,43,.12)'; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.lineTo(cx(Lkm), cy(ZMIN)); ctx.lineTo(cx(0), cy(ZMIN)); ctx.closePath(); ctx.fill();
      // sight line A → B (eyes 1.6 m above the ground)
      const vis = visibleAB(s); ctx.strokeStyle = vis ? SEM.a : SEM.graphite; ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx(0), cy(S[0].z + 1.6)); ctx.lineTo(cx(Lkm), cy(S.at(-1).z + 1.6)); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = SEM.v; ctx.font = font(10.5, { family: 'sans', weight: 700 }); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText('A', cx(0), cy(S[0].z) - 4); ctx.fillText('B', cx(Lkm), cy(S.at(-1).z) - 4);
    }
    ctx.restore();
  }

  function chrome(L, s) {
    ctx.save(); ctx.globalAlpha = 1 - V.tilt.value * 0.7;
    // north arrow and scale bar (map reading conventions)
    const nx = L.w - 26, ny = 34;
    ctx.fillStyle = SEM.ink; ctx.beginPath(); ctx.moveTo(nx, ny - 12); ctx.lineTo(nx + 5, ny + 4); ctx.lineTo(nx, ny); ctx.lineTo(nx - 5, ny + 4); ctx.closePath(); ctx.fill();
    ctx.font = font(10, { family: 'sans', weight: 600 }); ctx.textAlign = 'center'; ctx.fillText('N', nx, ny - 15);
    const a = P(L, 0.04, 1.02, ZMIN, 0), b = P(L, 0.24, 1.02, ZMIN, 0);
    if (V.tilt.value < 0.2 && V.profile.value < 0.2) {
      ctx.strokeStyle = SEM.ink; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(a[0], a[1] - 3); ctx.lineTo(a[0], a[1] + 3); ctx.moveTo(b[0], b[1] - 3); ctx.lineTo(b[0], b[1] + 3); ctx.stroke();
      ctx.font = font(9.5, { family: 'sans' }); ctx.textAlign = 'left'; ctx.fillText('0', a[0] - 2, a[1] + 12); ctx.fillText('2 km', b[0] - 8, b[1] + 12);
      ctx.textAlign = 'right'; ctx.fillText(`等高距 ${INTERVAL} m`, L.w - 14, a[1] + 12);
    }
    ctx.restore();
    ctx.save(); ctx.font = font(10, { family: 'sans' }); ctx.fillStyle = SEM.graphite; ctx.textAlign = 'left';
    if (V.rise.value > 0.05) ctx.fillText(`垂直夸大 ${s.exag} 倍`, 12, 18);
    if (hover && typeof hover === 'object') {
      const z = height(hover.u, hover.v);
      ctx.textAlign = 'right'; ctx.fillStyle = SEM.ink;
      ctx.fillText(`海拔 ≈ ${Math.round(z / 10) * 10} m · 坡度 ≈ ${slopeDeg(hover.u, hover.v).toFixed(0)}° · 等高线间隔 ≈ ${Math.round(spacingM(hover.u, hover.v) / 10) * 10} m`, L.w - 12, 18);
    }
    ctx.restore();
  }

  // ---------------- pointer: handles A/B, landmarks, rotating the tilted ground, reading elevation
  function local(e) { const r = canvas.getBoundingClientRect(), zf = plate.zoom || 1; return [(e.clientX - r.left) / zf, (e.clientY - r.top) / zf]; }
  function unproject(L, x, y, guess) {
    // invert the projection on the raised ground. Where the view is tilted a screen point can meet the ground in
    // more than one place (in front of and behind a hill); start from the point being dragged and take damped
    // Newton steps on the full projection, so a drag follows the surface continuously instead of jumping.
    let [u, v] = guess || [0.5, 0.5];
    const R = V.rise.value, at = (a, b) => P(L, a, b, height(clamp(a, 0, 1), clamp(b, 0, 1)), R), e = 0.004;
    for (let n = 0; n < 14; n++) {
      const o = at(u, v), du = at(u + e, v), dv = at(u, v + e);
      const ax = (du[0] - o[0]) / e, ay = (du[1] - o[1]) / e, bx = (dv[0] - o[0]) / e, by = (dv[1] - o[1]) / e, det = ax * by - ay * bx;
      if (Math.abs(det) < 1e-6) break;
      const rx = x - o[0], ry = y - o[1];
      let su = (rx * by - ry * bx) / det, sv = (ax * ry - ay * rx) / det;
      const m = Math.hypot(su, sv); if (m > 0.08) { su *= 0.08 / m; sv *= 0.08 / m; }
      u += su; v += sv;
      if (Math.hypot(rx, ry) < 0.3) break;
    }
    return [u, v];
  }
  function hit(e) {
    const [x, y] = local(e), s = store.get(), L = layout();
    if (V.profile.value > 0.5) for (const k of ['A', 'B']) { const pt = s[k], q = P(L, pt[0], pt[1], height(...pt), V.rise.value); if (Math.hypot(q[0] - x, q[1] - y) < 16) return { kind: k }; }
    if (V.labels.value > 0.5 || s.quiz) for (const k of Object.keys(landmarks())) { if (s.quiz && !QUIZ[k] && !k.startsWith('peak')) continue; const q = markPos(L, k, s); if (Math.hypot(q[0] - x, q[1] - y) < 14) return { kind: 'mark', k }; }
    const [u, v] = unproject(L, x, y);
    if (u >= 0 && u <= 1 && v >= 0 && v <= 1) return { kind: V.tilt.value > 0.3 ? 'orbit' : 'ground', u, v, x };
    return null;
  }
  if (interactive) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => {
      const h = hit(e); if (!h) return;
      e.preventDefault(); canvas.setPointerCapture(e.pointerId);
      if (h.kind === 'mark') { store.set({ mark: store.get().mark === h.k ? '' : h.k }); onEvent('mark'); return; }
      if (h.kind === 'ground' && V.profile.value > 0.5) { // tap the ground with a section shown: move the nearer end
        const s = store.get(), dA = Math.hypot(s.A[0] - h.u, s.A[1] - h.v), dB = Math.hypot(s.B[0] - h.u, s.B[1] - h.v);
        drag = { kind: dA < dB ? 'A' : 'B' }; store.set({ [drag.kind]: [clamp(h.u, 0.02, 0.98), clamp(h.v, 0.02, 0.98)] }); return;
      }
      drag = h.kind === 'orbit' ? { kind: 'orbit', x: h.x, yaw: store.get().yaw } : h;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (drag) {
        if (drag.kind === 'A' || drag.kind === 'B') { const [x, y] = local(e), [u, v] = unproject(layout(), x, y, store.get()[drag.kind]); store.set({ [drag.kind]: [clamp(u, 0.02, 0.98), clamp(v, 0.02, 0.98)] }); }
        else if (drag.kind === 'orbit') { const [x] = local(e); store.set({ yaw: clamp(drag.yaw + (x - drag.x) * 0.006, -1.05, 1.05) }); }
        return;
      }
      const h = hit(e);
      hover = h && h.kind === 'mark' ? h.k : h && (h.kind === 'ground' || h.kind === 'orbit') ? { u: h.u, v: h.v } : null;
      canvas.style.cursor = !h ? 'default' : h.kind === 'A' || h.kind === 'B' ? 'grab' : h.kind === 'mark' ? 'pointer' : h.kind === 'orbit' ? 'ew-resize' : 'crosshair';
      draw();
    });
    const end = () => { drag = null; };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', () => { if (!drag) { hover = null; draw(); } });
  }
  function onEvent() {}

  // ---------------- timeline: map → tilt → rise → ground (the page's transport bar drives it)
  let stopPlay = null;
  function play() {
    const s0 = store.get(); let f = s0.f >= 0.999 ? 0 : s0.f;
    store.set({ playing: true, ended: false });
    stopPlay && stopPlay();
    stopPlay = tick((dt) => {
      if (!store.get().playing) return false;
      f = Math.min(1, f + (dt * motion.scale) / 4.2);
      store.set({ f, view: { ...store.get().view, ...fromF(f) } });
      if (f >= 1) { store.set({ playing: false, ended: true }); return false; }
      return true;
    });
  }
  const unsub = store.subscribe((s, ch) => {
    if (ch.includes('view')) VIEWS.forEach((k) => V[k].to(s.view[k] ?? (k === 'labels' ? 1 : 0)));
    if (ch.includes('yaw')) yawS.to(s.yaw);
    draw();
  });
  ready = true;
  VIEWS.forEach((k) => V[k].set(store.get().view[k] ?? (k === 'labels' ? 1 : 0)));
  draw();
  return {
    canvas, draw,
    // where a section end sits on the canvas (CSS px): lets a test press the handle as a student would
    handle: (k) => { const s = store.get(), pt = s[k], zf = plate.zoom || 1, q = P(layout(), pt[0], pt[1], height(...pt), V.rise.value); return [q[0] * zf, q[1] * zf]; },
    resize: () => { plate.fit(); draw(); },
    dispose() { unsub(); stopPlay && stopPlay(); plate.dispose(); canvas.remove(); },
    play, pause: () => store.set({ playing: false }), toggle: () => (store.get().playing ? store.set({ playing: false }) : play()),
    stepFrame: (d) => { const f = clamp(store.get().f + d * 0.05, 0, 1); store.set({ playing: false, f, view: { ...store.get().view, ...fromF(f) } }); },
    scrub: { get: (s) => s.f || 0, set: (f, s) => ({ f, view: { ...s.view, ...fromF(f) } }), label: (s) => (s.f < 0.2 ? '地图' : s.f < 0.6 ? '分层升起' : s.f < 0.99 ? '连成地面' : '地面') },
  };
}
