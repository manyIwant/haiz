// HAIZ Teach · Round 03 · Surface Lab.
// One sheet of paper, five questions:
//   1 text on a bending page (selectable, copyable)      2 inputs on the page (focus, keyboard, Chinese IME)
//   3 live experiment controls (slider, buttons, SVG)     4 a flat illustration that rises into 3D from its own print
//   5 turning, light and interaction at the same time (state survives a full turn)
// The page is ONE real <article>. With HTML-in-Canvas it is painted into the paper texture by the browser and
// hit-tested through updateElementGeometry; on the curved part the geometry is the tangent plane under the pointer.
import * as THREE from 'three';
import { htmlInCanvas } from './caps.js';
import { HTMLSurface, planeMatrix, tangentMatrix, project } from './html-surface.js';
import { contours, height, ZMIN, ZMAX, INTERVAL } from '../ko/terrain-model.js';
import { PLACES } from '../ko/freefall-model.js';

const $ = (s) => document.querySelector(s);
const W = 540, H = 724, U = 100;           // page px, px per world unit
const R = 70;                               // curl radius, px
const G = PLACES.haikou.g;
const EXAG = 6;                             // vertical exaggeration of the terrain (stated on the page)
const caps = htmlInCanvas();
const page = $('#page');

// ================================================================ the page's own behaviour (identical on every path)
const st = { h: 1.8, t: 0, playing: false, rate: 1, pred: '', landed: false };
function grainURL() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  let s = 7; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '96,78,48' : '255,255,255'},${r() * 0.05})`; x.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r()); }
  return `url(${c.toDataURL()})`;
}
page.style.setProperty('--grain', grainURL());
page.querySelectorAll('.term').forEach((b) => {
  b.setAttribute('aria-expanded', 'false');
  b.addEventListener('click', () => { const n = $('#' + b.dataset.note); n.hidden = !n.hidden; b.setAttribute('aria-expanded', String(!n.hidden)); });
});
const T = () => Math.sqrt((2 * st.h) / G);
{ // ruler ticks every 10 % of h
  const g = $('#ticks'); let s = '';
  for (let i = 0; i <= 10; i++) { const y = 10 + i * 15; s += `<line x1="9" y1="${y}" x2="${i % 5 ? 13 : 16}" y2="${y}"/>`; if (i % 5 === 0) s += `<text x="1" y="${y + 2}">${i * 10}%</text>`; }
  g.innerHTML = s;
}
function renderBench() {
  $('#hEcho').textContent = st.h.toFixed(1);
  $('#tv').textContent = T().toFixed(3);
  const t = Math.min(st.t, T()), x = 0.5 * G * t * t, v = G * t;
  $('#ball').setAttribute('cy', (12 + (x / st.h) * 143).toFixed(2));
  $('#readout').textContent = `t = ${t.toFixed(3)} s　x = ${x.toFixed(2)} m　v = ${v.toFixed(2)} m/s`;
  const p = parseFloat(String(st.pred).replace('，', '.').replace(',', '.'));
  $('#verdict').textContent = !st.landed ? '' : !isFinite(p) ? `落地用时 ${T().toFixed(3)} s。先在上面写下你的预测再放手，可以对照。`
    : `你猜 ${p.toFixed(2)} s，实际 ${T().toFixed(3)} s，${Math.abs(p - T()) / T() < 0.05 ? '很接近！' : p > T() ? '比你想的快。' : '比你想的慢。'}`;
}
$('#h').addEventListener('input', (e) => { st.h = +e.target.value; st.t = 0; st.landed = false; renderBench(); });
$('#pred').addEventListener('input', (e) => { st.pred = e.target.value; renderBench(); });
let raf = 0, lastT = 0;
function play() {
  if (st.landed) st.t = 0;
  st.playing = true; st.landed = false; lastT = performance.now();
  const step = (now) => {
    st.t += ((now - lastT) / 1000) * st.rate; lastT = now;
    if (st.t >= T()) { st.t = T(); st.playing = false; st.landed = true; }
    renderBench();
    raf = st.playing ? requestAnimationFrame(step) : 0;
  };
  cancelAnimationFrame(raf); raf = requestAnimationFrame(step);
}
$('#drop').addEventListener('click', play);
$('#slow').addEventListener('click', (e) => { st.rate = st.rate === 1 ? 0.25 : 1; e.target.setAttribute('aria-pressed', String(st.rate !== 1)); });
$('#reset').addEventListener('click', () => { cancelAnimationFrame(raf); st.t = 0; st.playing = false; st.landed = false; renderBench(); });
renderBench();
// the printed contour map: the same polylines the 3D layers are made of
const LEVELS = contours(97);
{
  const sv = $('#cmap'); let s = '';
  for (const { level, lines } of LEVELS) for (const l of lines) s += `<path class="${level % 500 ? '' : 'idx'}" d="M${l.map((p) => `${(p[0] * 100).toFixed(2)},${(p[1] * 100).toFixed(2)}`).join('L')}"/>`;
  sv.innerHTML = s + '<text x="2" y="98" style="font:4px var(--sans);fill:#59625d">等高距 100 m · 0—10 km · 垂直夸大 6 倍</text>';
}

// ================================================================ without HTML-in-Canvas: plain DOM, same element
const capLine = $('#capLine');
if (!caps.native) {
  capLine.innerHTML = `HTML-in-Canvas：<b class="no">不支持</b>（${Object.entries(caps).filter(([k, v]) => !v && k !== 'legacyShape' && k !== 'native').map(([k]) => k).join('、') || '—'}）· 显示兼容渲染`;
  const host = $('#fallbackHost'); host.hidden = false; $('#lab').hidden = true;
  host.append(page);
  host.insertAdjacentHTML('beforeend', '<p class="note">这个浏览器不支持 HTML-in-Canvas。纸页按普通网页显示：文字、输入和实验都能用，但纸不会弯、光不会照到字上、插图不会从纸上升起。</p>');
  $('.slab-ctl').querySelectorAll('input,button').forEach((e) => { if (!['rise'].includes(e.id)) e.disabled = true; });
  window.__lab = { native: false, caps };
  await new Promise(() => {}); // the rest of this module is the native path: never continue past here
}
capLine.innerHTML = 'HTML-in-Canvas：<b>原生</b> · drawable · texElementSubImage2D · updateElementGeometry';

// ================================================================ the scene
const canvas = $('#lab');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const scene = new THREE.Scene(); scene.background = new THREE.Color('#b9a78d');
const cam = new THREE.PerspectiveCamera(30, 1, 1, 100);
const view = { yaw: 0, elev: 1.0, dist: 17 };
scene.add(new THREE.HemisphereLight(0xf3f5ff, 0xe0d2bb, 1.15));
const sun = new THREE.DirectionalLight(0xfff1de, 2.1);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
scene.add(sun, sun.target);
const desk = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: '#a8936f', roughness: 0.8 }));
desk.rotation.x = -Math.PI / 2; desk.receiveShadow = true; scene.add(desk);

const surface = new HTMLSurface(renderer);
const tex = surface.add(page, { width: W, height: H, scale: 3 });
surface.onupload = () => (dirty = true);

// paper: a grid in page px, bent on the CPU (front: the HTML texture, back: blank paper)
const NX = 72, NY = 72;
const geo = new THREE.BufferGeometry();
{
  const pos = new Float32Array((NX + 1) * (NY + 1) * 3), uv = new Float32Array((NX + 1) * (NY + 1) * 2), idx = [];
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const k = j * (NX + 1) + i; uv[k * 2] = i / NX; uv[k * 2 + 1] = 1 - j / NY; }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
}
const front = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, side: THREE.FrontSide }));
const back = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#f4efe2', roughness: 0.95, side: THREE.BackSide }));
front.castShadow = back.castShadow = true; front.receiveShadow = true;
scene.add(front, back);

let curl = 0;
/** page px → world, with the curl: the sheet leaves the desk at x = xc and rolls over a cylinder of radius R */
function sheet(x, y, out = new THREE.Vector3(), tx = null, ty = null) {
  const xc = W - curl * (W + Math.PI * R * 0.35);
  let X = x, Y = 0, dX = 1, dY = 0;
  if (x > xc) {
    const d = x - xc, th = d / R;
    if (th < Math.PI) { X = xc + R * Math.sin(th); Y = R * (1 - Math.cos(th)); dX = Math.cos(th); dY = Math.sin(th); }
    else { X = xc - (d - Math.PI * R); Y = 2 * R; dX = -1; dY = 0; }
  }
  out.set((X - W / 2) / U, Y / U + 0.012, (y - H / 2) / U);
  if (tx) tx.set(dX / U, dY / U, 0);
  if (ty) ty.set(0, 0, 1 / U);
  return out;
}
function bend() {
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { sheet((i / NX) * W, (j / NY) * H, v); p.setXYZ(j * (NX + 1) + i, v.x, v.y, v.z); }
  p.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere(); geo.computeBoundingBox();
  placeTerrain();
  dirty = true;
}

// ================================================================ the illustration that rises from its own print
let rise = 0, mapRect = null;
const terrain = new THREE.Group(); scene.add(terrain);
const TN = 64;
const tGeo = new THREE.BufferGeometry();
{
  const n = (TN + 1) * (TN + 1), col = new Float32Array(n * 3), idx = [];
  const ramp = [[100, '#c9cfa6'], [300, '#d9d3a0'], [500, '#d2b98a'], [700, '#bf9a72'], [900, '#a98468']].map(([z, c]) => [z, new THREE.Color(c)]);
  for (let j = 0; j <= TN; j++) for (let i = 0; i <= TN; i++) {
    const z = height(i / TN, j / TN); let k = 0; while (k < ramp.length - 2 && z > ramp[k + 1][0]) k++;
    const c = ramp[k][1].clone().lerp(ramp[k + 1][1], Math.min(1, Math.max(0, (z - ramp[k][0]) / (ramp[k + 1][0] - ramp[k][0])))).convertSRGBToLinear();
    col.set([c.r, c.g, c.b], (j * (TN + 1) + i) * 3);
  }
  for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) { const a = j * (TN + 1) + i, b = a + 1, c = a + TN + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  tGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  tGeo.setAttribute('color', new THREE.BufferAttribute(col, 3)); tGeo.setIndex(idx);
}
const ground = new THREE.Mesh(tGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, transparent: true, opacity: 0, side: THREE.DoubleSide }));
ground.castShadow = true; terrain.add(ground);
const rings = LEVELS.flatMap(({ level, lines }) => lines.map((l) => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(l.length * 3), 3));
  const m = new THREE.Line(g, new THREE.LineBasicMaterial({ color: level % 500 ? '#6b5639' : '#3a2c1c', transparent: true }));
  m.userData = { level, pts: l }; terrain.add(m); return m;
}));
const zW = (z) => ((z - ZMIN) / (ZMAX - ZMIN)) * (150 * (ZMAX - ZMIN) / 10000) * EXAG / U; // world height of elevation z
function mapLayout() {
  // the map's place on the page, from layout (not from the screen)
  // measured on the wrapping <div>: an <svg> has no offsetLeft/offsetParent, which made every lifted point NaN
  let x = 0, y = 0, n = $('#cmapBox');
  const w = n.clientWidth, h = n.clientHeight;
  while (n && n !== page) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
  mapRect = { x, y, w, h };
}
const _p = new THREE.Vector3(), _tx = new THREE.Vector3(), _ty = new THREE.Vector3(), _n = new THREE.Vector3();
function onSheet(u, v, lift, out) {
  sheet(mapRect.x + u * mapRect.w, mapRect.y + v * mapRect.h, out, _tx, _ty);
  _n.crossVectors(_ty, _tx).normalize();
  return out.addScaledVector(_n, lift + 0.004);
}
function placeTerrain() {
  if (!mapRect) return;
  terrain.visible = rise > 0.001;
  if (!terrain.visible) return;
  const a = Math.min(1, rise), b = Math.max(0, rise - 1);
  for (const m of rings) {
    const p = m.geometry.attributes.position, L = m.userData.level;
    m.userData.pts.forEach((q, i) => { onSheet(q[0], q[1], zW(L) * smooth(a), _p); p.setXYZ(i, _p.x, _p.y, _p.z); });
    p.needsUpdate = true; m.geometry.computeBoundingSphere();
    m.material.opacity = 0.35 + 0.65 * a;
  }
  const p = tGeo.attributes.position;
  for (let j = 0; j <= TN; j++) for (let i = 0; i <= TN; i++) { onSheet(i / TN, j / TN, zW(height(i / TN, j / TN)) * smooth(a) - 0.003, _p); p.setXYZ(j * (TN + 1) + i, _p.x, _p.y, _p.z); }
  p.needsUpdate = true; tGeo.computeVertexNormals(); tGeo.computeBoundingSphere();
  ground.material.opacity = smooth(b); ground.visible = b > 0.001; ground.material.depthWrite = b > 0.6;
  dirty = true;
}
const smooth = (t) => t * t * (3 - 2 * t);

// ================================================================ camera, light, render on demand
let dirty = true, lightK = -0.35;
function aim() {
  const ce = Math.cos(view.elev);
  cam.position.set(Math.sin(view.yaw) * ce * view.dist, Math.sin(view.elev) * view.dist, Math.cos(view.yaw) * ce * view.dist + 0.4);
  cam.lookAt(0, 0, 0.4); cam.updateMatrixWorld(true);
  sun.position.set(lightK * 14, 16, 6 - Math.abs(lightK) * 4); sun.target.position.set(0, 0, 0);
}
function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false); cam.aspect = r.width / r.height;
  view.dist = Math.max(14, 13.5 / Math.min(1, cam.aspect * 0.9));
  cam.updateProjectionMatrix(); dirty = true;
}
addEventListener('resize', resize);
const fps = { hist: [], last: 0 };
function frame(now) {
  requestAnimationFrame(frame);
  if (anim) anim(now);
  if (!dirty) { fps.last = 0; return; }
  if (fps.last) { fps.hist.push(now - fps.last); if (fps.hist.length > 240) fps.hist.shift(); }
  fps.last = now;
  aim();
  const t0 = performance.now(); renderer.render(scene, cam); fps.render = performance.now() - t0;
  dirty = false;
  updateGeometry();
  if ((stats.n = (stats.n || 0) + 1) % 10 === 0) showStats();
}

// ================================================================ hit testing: where is the page on the canvas?
let hitMode = 'tangent', lastHit = null;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const cssSize = () => ({ w: canvas.clientWidth, h: canvas.clientHeight });
function flatMatrix() { // the whole sheet as if it were flat: right on the flat part, wrong on the curl
  const { w, h } = cssSize();
  const m = new THREE.Matrix4().set(1 / U, 0, 0, -W / 2 / U, 0, 0, 0, 0.012, 0, 1 / U, 0, -H / 2 / U, 0, 0, 0, 1);
  return planeMatrix(cam, m, w, h);
}
function pagePointAt(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, cam);
  const h = ray.intersectObjects([front, back], false)[0];
  if (!h || !h.uv) return null;
  return { x: h.uv.x * W, y: (1 - h.uv.y) * H };
}
function tangentAt(x, y) {
  const { w, h } = cssSize();
  sheet(x, y, _p, _tx, _ty);
  return tangentMatrix(cam, _p.clone(), _tx.clone(), _ty.clone(), x, y, w, h);
}
function updateGeometry(ev) {
  if (hitMode === 'off') { surface.setGeometry(page, null); return; }
  if (hitMode === 'plane' || curl < 1e-4) { surface.setGeometry(page, flatMatrix()); return; }
  // tangent mode on a curved sheet: follow the pointer
  const pt = ev ? pagePointAt(ev.clientX, ev.clientY) : lastHit;
  if (pt) { lastHit = pt; surface.setGeometry(page, tangentAt(pt.x, pt.y)); } else surface.setGeometry(page, flatMatrix());
}
// pointermove on the canvas (bubbling up from the page too): move the tangent plane under the pointer
canvas.addEventListener('pointermove', (e) => updateGeometry(e), { capture: true });
canvas.addEventListener('pointerdown', (e) => updateGeometry(e), { capture: true });
// orbit by dragging the desk (not the page)
let orbit = null;
canvas.addEventListener('pointerdown', (e) => { if (e.target !== canvas) return; orbit = { x: e.clientX, y: e.clientY, yaw: view.yaw, elev: view.elev }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (!orbit) return; view.yaw = Math.max(-0.9, Math.min(0.9, orbit.yaw - (e.clientX - orbit.x) * 0.005)); view.elev = Math.max(0.45, Math.min(1.4, orbit.elev + (e.clientY - orbit.y) * 0.004)); dirty = true; });
canvas.addEventListener('pointerup', () => (orbit = null));

// ================================================================ controls
let anim = null;
$('#curl').addEventListener('input', (e) => { anim = null; curl = +e.target.value; bend(); });
$('#light').addEventListener('input', (e) => { lightK = +e.target.value; dirty = true; });
$('#rise').addEventListener('input', (e) => { rise = +e.target.value; placeTerrain(); });
document.querySelectorAll('input[name=hit]').forEach((r) => r.addEventListener('change', () => { hitMode = r.value; updateGeometry(); dirty = true; }));
$('#turn').addEventListener('click', () => {
  const t0 = performance.now(), D = 1300, HOLD = 500;
  anim = (now) => {
    const t = now - t0, f = t < D ? t / D : t < D + HOLD ? 1 : t < 2 * D + HOLD ? 1 - (t - D - HOLD) / D : 0;
    curl = f * f * (3 - 2 * f); $('#curl').value = curl; bend();
    if (t >= 2 * D + HOLD) anim = null;
  };
});

// ================================================================ numbers
const stats = {};
function showStats() {
  const s = surface.stats, h = fps.hist.slice(-120), avg = h.length ? h.reduce((a, b) => a + b, 0) / h.length : 0;
  const sorted = [...h].sort((a, b) => a - b), p95 = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0;
  const rows = [
    ['帧间隔 均值', avg ? `${avg.toFixed(1)} ms` : '静止'], ['帧间隔 p95', p95 ? `${p95.toFixed(1)} ms` : '—'], ['渲染一帧', `${(fps.render || 0).toFixed(1)} ms`],
    ['纹理上传', `${s.uploads}（整页 ${s.full} / 局部 ${s.partial}）`], ['上传耗时 均值', s.uploads ? `${(s.ms / s.uploads).toFixed(2)} ms` : '—'], ['上传耗时 最大', `${s.maxMs.toFixed(1)} ms`],
    ['纹理', `${(W * 3)}×${(H * 3)} · ${((W * 3 * H * 3 * 4 * 1.33) / 1048576).toFixed(1)} MB`], ['命中映射', { tangent: '切平面', plane: '整页平面', off: '关' }[hitMode]],
    ['GPU', renderer.getContext().getParameter(renderer.getContext().RENDERER).slice(0, 26)],
  ];
  $('#stats').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
}

// ================================================================ start
await (document.fonts?.ready || Promise.resolve());
resize(); aim(); mapLayout(); bend(); updateGeometry(); showStats();
requestAnimationFrame(frame);
// a hook for the tests and recordings: page px → screen px through the real (bent) sheet
window.__lab = {
  native: true, caps, surface, page, cam, terrain,
  setCurl(c) { anim = null; curl = c; $('#curl').value = c; bend(); aim(); },
  setRise(r) { rise = r; $('#rise').value = r; placeTerrain(); },
  setHitMode(m) { hitMode = m; updateGeometry(); },
  toScreen(x, y) { aim(); const v = sheet(x, y).project(cam), r = canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; },
  pagePointAt, tangentAt, flatMatrix, project,
  get st() { return st; }, get dirty() { return dirty; }, fps, render: () => { dirty = true; },
};
