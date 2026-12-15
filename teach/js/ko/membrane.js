// Cell membrane · Knowledge Object (WebGL).
//
// One set of molecules — every phospholipid, protein, sugar chain and cholesterol has an id and a
// position in its leaflet — drawn at several scales and in several manners:
//   cell        the whole cell; the membrane is a line
//   patch       a ~20 nm square of bilayer, molecule by molecule
//   schematic   the same molecules in the textbook manner: heads become flat circles, tails thin strokes
//   cut         a section plane slices the patch to show the classic side view
//   fluid       lipids and proteins diffuse in the plane; temperature sets how fast
//   fusion      proteins coloured by which "cell" they came from, as in the 1970 cell-fusion experiment
// Changing manner never moves a molecule: positions are shared, only how each is drawn changes.

import * as THREE from '../../vendor/three/three.module.min.js';
import { SEM, font, line, lerp, clamp, smooth, quality } from '../core/plate.js';
import { spring, tick, motion } from '../core/clock.js';

export const meta = { id: 'membrane', title: '细胞膜的结构', representations: ['cell', 'patch', 'schematic', 'cut', 'fluid', 'fusion'] };

export const BC = { head: '#c8875e', tail: '#ddd3bb', protein: '#4f7ea3', glycan: '#5f8f5a', chol: '#b59a3a', human: '#b8462b', mouse: '#2f7a58', ink: '#1d2422' };

export function defaultState(o = {}) {
  return { temp: 37, chol: 1, playing: false, simT: 0, seed: 3, view: { zoom: 1, schem: 0, cut: 0, labels: 1, fusion: 0 }, ...o };
}
export const liveMap = {
  temp: { get: (s) => s.temp, set: (v) => ({ temp: v }) },
  chol: { get: (s) => s.chol, set: (v) => ({ chol: +v }) },
};
export const recordReady = () => true;

// relative lateral mobility: Arrhenius-like with a gel transition below ~15 °C (illustrative, see course notes)
export const fmtMob = (m) => (m >= 0.1 ? m.toFixed(2) : m.toPrecision(1));
export function mobility(temp, chol) {
  const k = Math.exp(0.055 * (temp - 37));
  const gel = 1 / (1 + Math.exp(-(temp - 15) / 1.5)); // Frye & Edidin 1970: mixing essentially stops below ~15 °C
  const c = chol ? 0.75 : 1;
  return k * (0.02 + 0.98 * gel) * c;
}

export function mount(host, store, { interactive = true } = {}) {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:absolute;inset:0';
  host.appendChild(wrap);
  const canvas = document.createElement('canvas');
  canvas.className = 'ko-canvas';
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  const over = document.createElement('canvas');
  over.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  wrap.append(canvas, over);
  const g = over.getContext('2d');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: quality() > 0, alpha: true, powerPreference: 'low-power' }); }
  catch (e) { wrap.innerHTML = '<p class="ui" style="padding:24px">这台设备无法启用三维图形。课程的文字与图解仍可使用。</p>'; return { canvas, resize() {}, dispose() {}, draw() {} }; }
  renderer.setClearColor(0x000000, 0);
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 6000);
  scene.add(new THREE.HemisphereLight(0xfffaf0, 0x8a8070, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(30, 60, 40); scene.add(key);

  // ---------------- molecules (1 unit = 1 nm)
  const q = quality();
  const HALF = q >= 2 ? 11 : q === 1 ? 9 : 7; // patch half-width
  const APL = 0.66;                           // area per lipid, nm²
  const HEAD_Y = 3.55, TAIL_L = 2.9;
  let seed = store.get().seed * 9973;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // proteins first (they exclude lipids)
  const proteins = [];
  const addProt = (kind, x, z, extra = {}) => proteins.push({ kind, x, z, r: kind === 'channel' ? 2.1 : kind === 'peripheral' ? 1.4 : 1.5, side: extra.side || 0, glycan: !!extra.glycan, id: proteins.length, home: x < 0 ? 'human' : 'mouse', ...extra });
  const nP = Math.round((HALF * HALF) / 14);
  for (let i = 0; i < nP; i++) {
    const kind = i % 4 === 0 ? 'channel' : i % 4 === 1 ? 'peripheral' : 'tm';
    let x, z, ok, tries = 0;
    do { x = (rnd() * 2 - 1) * (HALF - 2); z = (rnd() * 2 - 1) * (HALF - 2); ok = proteins.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + 2.6); } while (!ok && ++tries < 60);
    addProt(kind, x, z, { side: kind === 'peripheral' ? (rnd() < 0.6 ? -1 : 1) : 0, glycan: kind === 'tm' && rnd() < 0.7 });
  }
  const lipids = [];
  const spacing = Math.sqrt(APL);
  [1, -1].forEach((leaf) => {
    for (let x = -HALF; x < HALF; x += spacing) for (let z = -HALF; z < HALF; z += spacing) {
      const jx = x + (rnd() - 0.5) * spacing * 0.5, jz = z + (rnd() - 0.5) * spacing * 0.5;
      if (proteins.some((p) => (p.kind !== 'peripheral' || p.side === leaf) && p.kind !== 'peripheral' && Math.hypot(p.x - jx, p.z - jz) < p.r + 0.35)) continue;
      const isChol = rnd() < 0.18;
      lipids.push({ leaf, x: jx, z: jz, chol: isChol, kink: rnd() < 0.45, rot: rnd() * Math.PI * 2, glycan: leaf === 1 && !isChol && rnd() < 0.035, ph: rnd() * 10 });
    }
  });

  const tmp = new THREE.Object3D();
  const col = new THREE.Color();
  const std = (hex, opts = {}) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.62, metalness: 0, ...opts });
  const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 100);
  const mats = {
    head: std(BC.head, { roughness: 0.45 }),
    tail: std(BC.tail, { roughness: 0.8 }),
    chol: std(BC.chol, { roughness: 0.5 }),
    prot: std(0xffffff, { roughness: 0.55 }), // per-instance colour carries the hue (instanceColor multiplies)
    gly: std(BC.glycan, { roughness: 0.6 }),
  };
  Object.values(mats).forEach((m) => { m.clippingPlanes = [clip]; m.side = THREE.DoubleSide; });
  const lipLip = lipids.filter((l) => !l.chol), lipChol = lipids.filter((l) => l.chol);
  const headMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, q ? 12 : 8, q ? 8 : 6), mats.head, lipLip.length);
  const tailMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.1, 1, 6, 1), mats.tail, lipLip.length * 2);
  const cholMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.2, 1, 6, 1), mats.chol, lipChol.length);
  const cholHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6), mats.head, lipChol.length);
  // proteins: helix bundles (cylinders) — channels leave a pore
  const helices = [];
  proteins.forEach((p) => {
    if (p.kind === 'peripheral') return;
    const n = p.kind === 'channel' ? 6 : 4, R = p.kind === 'channel' ? 1.45 : 0.75;
    for (let i = 0; i < n; i++) helices.push({ p, a: (i / n) * Math.PI * 2, R });
  });
  const helixMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.62, 0.62, 1, 10, 1), mats.prot, helices.length);
  const periph = proteins.filter((p) => p.kind === 'peripheral');
  const blobGeo = new THREE.IcosahedronGeometry(1, 2);
  const blobMesh = new THREE.InstancedMesh(blobGeo, mats.prot, periph.length * 3);
  // sugar chains (glycocalyx) on the outer face only
  const glyBeads = [];
  proteins.filter((p) => p.glycan).forEach((p) => { for (let i = 0; i < 6; i++) glyBeads.push({ p, i, br: i > 2 ? (i % 2 ? 1 : -1) : 0 }); });
  lipLip.filter((l) => l.glycan).forEach((l) => { for (let i = 0; i < 4; i++) glyBeads.push({ l, i, br: i > 1 ? (i % 2 ? 1 : -1) : 0 }); });
  const glyMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.33, 8, 6), mats.gly, glyBeads.length);
  const patch = new THREE.Group();
  patch.add(headMesh, tailMesh, cholMesh, cholHead, helixMesh, blobMesh, glyMesh);
  scene.add(patch);
  [headMesh, tailMesh, cholMesh, cholHead, helixMesh, blobMesh, glyMesh].forEach((m) => { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; });

  // cell scale: a sphere whose top touches the patch (not to scale: the cell would be ~1000× larger)
  const CELL_R = 420;
  const cell = new THREE.Mesh(new THREE.SphereGeometry(CELL_R, 96, 64), new THREE.MeshStandardMaterial({ color: 0xe9e2cf, roughness: 0.9, transparent: true, opacity: 0.55, depthWrite: false }));
  cell.position.set(0, -CELL_R - 0.5, 0);
  const nucleus = new THREE.Mesh(new THREE.SphereGeometry(CELL_R * 0.32, 48, 32), new THREE.MeshStandardMaterial({ color: 0xc9b9a0, roughness: 0.9 }));
  nucleus.position.set(CELL_R * 0.15, -CELL_R * 1.1, CELL_R * 0.1);
  const nucleus2 = nucleus.clone(); nucleus2.material = nucleus.material.clone(); nucleus2.material.color.set(0xb9a98e);
  nucleus2.position.set(CELL_R * 0.25, -CELL_R * 0.95, -CELL_R * 0.05); nucleus2.visible = false;
  scene.add(cell, nucleus, nucleus2);

  // ---------------- the fused cell (heterokaryon): fluorescent antibody markers on the whole surface
  // Observed in the real experiment at cell scale; each marker stands for many labelled surface proteins.
  const NM = q >= 2 ? 900 : q === 1 ? 600 : 360;
  const marks = [];
  for (let i = 0; i < NM; i++) {
    const y = 1 - 2 * (i + 0.5) / NM, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    marks.push({ v: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r) });
  }
  const homeMarks = () => marks.forEach((m, i) => { const y = 1 - 2 * (i + 0.5) / NM, r = Math.sqrt(1 - y * y), a = i * 2.399963; m.v.set(Math.cos(a) * r, y, Math.sin(a) * r); m.home = m.v.x < 0 ? 'human' : 'mouse'; });
  homeMarks();
  const markMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const markMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), markMat, NM);
  markMesh.frustumCulled = false; markMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  marks.forEach((m, i) => markMesh.setColorAt(i, col.set(m.home === 'human' ? BC.human : BC.mouse)));
  markMesh.position.copy(cell.position);
  scene.add(markMesh);
  const MIN_PER_T = 4; // simulated minutes per simulation second in the fusion view (40 min ≈ 10 s)
  function diffuseMarks(dtMin, s) {
    // rotational diffusion on the unit sphere; D calibrated so that 37 °C with cholesterol mixes in ≈ 40 min
    const D = 0.08 * mobility(s.temp, s.chol); // rad² per minute
    const sig = Math.sqrt(2 * D * dtMin);
    const ax = new THREE.Vector3();
    marks.forEach((m) => {
      ax.set(gauss(), gauss(), gauss()).cross(m.v).normalize();
      m.v.applyAxisAngle(ax, gauss() * sig).normalize();
    });
  }
  function markMixing() {
    // 0 = two separated halves, 1 = evenly mixed: compares the centroids of the two colours
    let hx = 0, hn = 0, mx = 0, mn = 0;
    marks.forEach((m) => { if (m.home === 'human') { hx += m.v.x; hn++; } else { mx += m.v.x; mn++; } });
    return clamp(1 - Math.abs(hx / Math.max(1, hn) - mx / Math.max(1, mn)), 0, 1);
  }

  const V = {};
  ['zoom', 'schem', 'cut', 'labels', 'fusion'].forEach((k) => (V[k] = spring(store.get().view[k] ?? 0, { stiffness: 60, damping: 16, onChange: () => draw() })));

  // ---------------- per-frame placement (positions shared by every manner)
  function place(s) {
    const sc = smooth(V.schem.value);
    const tailW = lerp(1, 0.45, sc), headS = lerp(1, 1.18, sc);
    const t = s.simT;
    let hi = 0, ti = 0;
    lipLip.forEach((l, i) => {
      const yH = l.leaf * HEAD_Y;
      const wob = Math.sin(t * 3 + l.ph) * 0.06 * (1 - sc);
      tmp.position.set(l.x, yH, l.z); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(headS); tmp.updateMatrix();
      headMesh.setMatrixAt(i, tmp.matrix);
      for (let k = 0; k < 2; k++) {
        const off = (k ? 0.19 : -0.19);
        const ox = Math.cos(l.rot) * off, oz = Math.sin(l.rot) * off;
        const len = TAIL_L * (l.kink && k ? 0.86 : 1);
        const tilt = (l.kink && k ? 0.22 : 0.05) * (1 - sc * 0.7) + wob;
        tmp.position.set(l.x + ox, yH - l.leaf * (0.42 + len / 2), l.z + oz);
        tmp.rotation.set(tilt * Math.sin(l.rot), 0, tilt * Math.cos(l.rot));
        tmp.scale.set(tailW, len, tailW); tmp.updateMatrix();
        tailMesh.setMatrixAt(ti++, tmp.matrix);
      }
      hi++;
    });
    lipChol.forEach((l, i) => {
      const yH = l.leaf * (HEAD_Y - 0.5);
      tmp.position.set(l.x, yH, l.z); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(headS); tmp.updateMatrix(); cholHead.setMatrixAt(i, tmp.matrix);
      tmp.position.set(l.x, yH - l.leaf * 1.2, l.z); tmp.scale.set(lerp(1, 0.7, sc), 2, lerp(1, 0.7, sc)); tmp.updateMatrix(); cholMesh.setMatrixAt(i, tmp.matrix);
    });
    const fus = smooth(V.fusion.value);
    helices.forEach((h, i) => {
      const x = h.p.x + Math.cos(h.a) * h.R, z = h.p.z + Math.sin(h.a) * h.R;
      tmp.position.set(x, 0.4 * (h.p.glycan ? 1 : 0), z); tmp.rotation.set(0.08 * Math.sin(h.a), 0, 0.08 * Math.cos(h.a)); tmp.scale.set(1, 9.4, 1); tmp.updateMatrix();
      helixMesh.setMatrixAt(i, tmp.matrix);
      col.set(BC.protein).lerp(new THREE.Color(h.p.home === 'human' ? BC.human : BC.mouse), fus);
      helixMesh.setColorAt(i, col);
    });
    periph.forEach((p, i) => {
      for (let k = 0; k < 3; k++) {
        const a = k * 2.1 + p.id;
        tmp.position.set(p.x + Math.cos(a) * 0.7, p.side * (HEAD_Y + 1.1 + (k === 2 ? 0.6 : 0)), p.z + Math.sin(a) * 0.7);
        tmp.rotation.set(a, a * 0.5, 0); tmp.scale.setScalar(k === 2 ? 0.9 : 1.15); tmp.updateMatrix();
        blobMesh.setMatrixAt(i * 3 + k, tmp.matrix);
        col.set(BC.protein).lerp(new THREE.Color(p.home === 'human' ? BC.human : BC.mouse), fus);
        blobMesh.setColorAt(i * 3 + k, col);
      }
    });
    glyBeads.forEach((b, i) => {
      const base = b.p ? { x: b.p.x, z: b.p.z, y: 4.9 + 0.4 } : { x: b.l.x, z: b.l.z, y: HEAD_Y + 0.6 };
      const step = 0.62;
      const sway = Math.sin(t * 1.3 + (b.p ? b.p.id : b.l.ph) + b.i) * 0.12 * (1 - sc);
      tmp.position.set(base.x + b.br * 0.45 * (b.i > 1 ? 1 : 0) + sway, base.y + Math.min(b.i, 3) * step + (b.i > 3 ? 0.2 : 0), base.z + sway * 0.6);
      tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(1); tmp.updateMatrix();
      glyMesh.setMatrixAt(i, tmp.matrix);
    });
    [headMesh, tailMesh, cholMesh, cholHead, helixMesh, blobMesh, glyMesh].forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    // manner: schematic flattens the lighting toward flat, printed colour
    Object.entries(mats).forEach(([k, m]) => { m.roughness = lerp(0.6, 1, sc); m.emissive = (k === 'prot' ? new THREE.Color(BC.protein) : m.color.clone()).multiplyScalar(0.55 * sc); });
    const fz = smooth(V.fusion.value) * (1 - smooth(clamp(V.zoom.value / 0.5, 0, 1)));
    markMesh.visible = fz > 0.02;
    if (markMesh.visible) marks.forEach((m, i) => { tmp.position.copy(m.v).multiplyScalar(CELL_R * 1.004); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(CELL_R * 0.022 * fz); tmp.updateMatrix(); markMesh.setMatrixAt(i, tmp.matrix); });
    markMesh.instanceMatrix.needsUpdate = true;
    // the section plane slides in from the front
    clip.constant = lerp(100, 0.2, smooth(V.cut.value));
  }

  // ---------------- diffusion (2D random walk in each leaflet, periodic box)
  function diffuse(dt, s) {
    const D = mobility(s.temp, s.chol); // nm² per sim-second (illustrative scale)
    const sl = Math.sqrt(2 * D * dt) * 2.2, sp = sl * 0.22;
    const wrapX = (v) => (v > HALF ? v - 2 * HALF : v < -HALF ? v + 2 * HALF : v);
    lipids.forEach((l) => {
      let nx = l.x + gauss() * sl, nz = l.z + gauss() * sl;
      if (proteins.some((p) => p.kind !== 'peripheral' && Math.hypot(p.x - nx, p.z - nz) < p.r + 0.3)) return;
      l.x = wrapX(nx); l.z = wrapX(nz); l.rot += gauss() * 0.3;
    });
    proteins.forEach((p) => {
      const nx = wrapX(p.x + gauss() * sp), nz = wrapX(p.z + gauss() * sp);
      if (proteins.some((o) => o !== p && Math.hypot(o.x - nx, o.z - nz) < o.r + p.r + 0.3)) return;
      p.x = nx; p.z = nz;
    });
  }
  function gauss() { return Math.sqrt(-2 * Math.log(Math.max(1e-9, rnd()))) * Math.cos(6.283185 * rnd()); }

  // ---------------- camera
  let W = 1, H = 1, dpr = 1, slow = 0, scaleRes = 1;
  let yaw = 0.62, pitch = 0.36;
  function fit() {
    W = Math.max(1, wrap.clientWidth); H = Math.max(1, wrap.clientHeight);
    dpr = Math.min(window.devicePixelRatio || 1, q === 0 ? 1 : 2);
    renderer.setPixelRatio(dpr * scaleRes); renderer.setSize(W, H, false);
    over.width = W * dpr; over.height = H * dpr;
    camera.aspect = W / H; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(() => { fit(); draw(); }); ro.observe(wrap);
  function rig() {
    const z = V.zoom.value; // 0 = whole cell, 1 = patch
    const cutK = smooth(V.cut.value);
    const vf = 30 * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
    const fovMin = Math.min(vf, hf);
    const dPatch = (HALF * 1.25) / Math.tan(fovMin / 2);
    const dCell = (CELL_R * 1.35) / Math.tan(fovMin / 2);
    // logarithmic zoom: equal steps of the slider are equal factors of scale
    const d = Math.exp(lerp(Math.log(dCell), Math.log(dPatch), smooth(z)));
    const fK = smooth(V.fusion.value) * (1 - smooth(z));
    const p = lerp(lerp(pitch, 0.04, cutK), 0.25, fK), yw = lerp(lerp(yaw, 0, cutK), 0, fK);
    const tgtY = lerp(-CELL_R, 0, smooth(z));
    camera.position.set(Math.sin(yw) * Math.cos(p) * d, tgtY + Math.sin(p) * d, Math.cos(yw) * Math.cos(p) * d);
    camera.lookAt(0, tgtY, 0);
    camera.near = Math.max(0.1, d * 0.02); camera.far = d * 4 + CELL_R * 3;
    camera.updateProjectionMatrix();
    patch.visible = z > 0.35;
    const cellVis = 1 - smooth(clamp((z - 0.55) / 0.35, 0, 1));
    cell.visible = nucleus.visible = cellVis > 0.01;
    nucleus2.visible = cell.visible && V.fusion.value > 0.5;
    cell.material.opacity = lerp(0.55, 0.9, smooth(V.fusion.value)) * cellVis;
    return { z, d };
  }

  function draw() {
    const s = store.get();
    place(s);
    const R = rig();
    renderer.render(scene, camera);
    annotate(s, R);
  }
  const proj = (v) => { const p = v.clone().project(camera); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H, p.z]; };
  function annotate(s, R) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const fs = clamp(W * 0.012, 11, 16);
    // scale bar: 10 nm or 2 µm etc. computed from the actual projection
    const worldPerPx = (2 * R.d * Math.tan((camera.fov * Math.PI / 180) / 2)) / H;
    const target = 120 * worldPerPx; // nm in 120 px
    const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
    const nm = steps.find((x) => x >= target * 0.6) || 5000;
    const px = nm / worldPerPx;
    g.strokeStyle = SEM.ink; g.lineWidth = 2; line(g, 18, H - 22, 18 + px, H - 22);
    line(g, 18, H - 27, 18, H - 17); line(g, 18 + px, H - 27, 18 + px, H - 17);
    g.font = font(fs * 0.9, { family: 'sans' }); g.fillStyle = SEM.ink; g.textAlign = 'left';
    // at cell scale the drawing is compressed ~1000×: say so instead of printing a false scale
    if (R.z < 0.5) {
      g.fillText('细胞尺度：约 10–30 μm（示意，未按比例）', 18, H - 32);
      const [mx, my] = proj(new THREE.Vector3(0, 0, 0));
      const a = (1 - smooth(clamp(R.z / 0.45, 0, 1))) * (1 - smooth(V.fusion.value)), sz = 14;
      g.save(); g.globalAlpha = a; g.strokeStyle = BC.human; g.lineWidth = 1.5; g.strokeRect(mx - sz / 2, my - sz / 2, sz, sz);
      g.beginPath(); g.moveTo(mx + sz / 2, my - sz / 2); g.lineTo(mx + 60, my - 50); g.stroke();
      g.font = font(fs, { family: 'serif', weight: 600 }); g.fillStyle = BC.human; g.textAlign = 'left';
      g.fillText('细胞膜：放大这一小块', mx + 64, my - 50);
      const [nx, ny] = proj(nucleus.position);
      g.fillStyle = SEM.graphite; g.textAlign = 'center'; g.fillText('细胞核', nx, ny + 4);
      g.globalAlpha = 1;
      g.restore();
    }
    else g.fillText(`${nm} nm`, 18, H - 32);
    if (R.z > 0.6 && V.labels.value > 0.3) {
      g.save(); g.globalAlpha = smooth(clamp((R.z - 0.6) / 0.3, 0, 1)) * V.labels.value;
      const lab = (wx, wy, wz, text, color, dx = 60, dy = -30) => {
        const [x, y, zz] = proj(new THREE.Vector3(wx, wy, wz));
        if (zz > 1) return;
        g.strokeStyle = 'rgba(29,36,34,.55)'; g.lineWidth = 1; line(g, x, y, x + dx, y + dy);
        g.fillStyle = color; g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill();
        g.font = font(fs, { family: 'serif', weight: 600 }); g.textAlign = dx > 0 ? 'left' : 'right';
        g.strokeStyle = 'rgba(243,240,231,.9)'; g.lineWidth = 3.5; g.strokeText(text, x + dx + (dx > 0 ? 4 : -4), y + dy + 4);
        g.fillStyle = color; g.fillText(text, x + dx + (dx > 0 ? 4 : -4), y + dy + 4);
      };
      // anchors: the molecules nearest the viewer (or nearest the section plane when cut)
      const lim = clip.constant;
      const vis = (z) => z <= lim - 0.3;
      const score = (x, z) => (V.cut.value > 0.5 ? z : z + x * Math.sin(yaw));
      const best = (arr, f = () => true) => arr.filter((o) => vis(o.z) && f(o)).reduce((b, o) => (!b || score(o.x, o.z) > score(b.x, b.z) ? o : b), null);
      const front = best(lipLip, (l) => l.leaf === 1 && l.x < 0);
      const frontIn = best(lipLip, (l) => l.leaf === -1 && l.x < 0);
      const ch = best(proteins, (p) => p.kind === 'channel');
      const tm = best(proteins, (p) => p.kind === 'tm' && p !== ch);
      const gl = best(proteins, (p) => p.glycan);
      const pe = best(periph);
      const c = best(lipChol, (l) => l.x < 0);
      const L = [], Rr = [];
      const add = (side, o, wy, text, color) => { if (!o) return; const [x, y, zz] = proj(new THREE.Vector3(o.x, wy, o.z)); if (zz < 1) side.push({ x, y, text, color }); };
      add(L, front, HEAD_Y, '亲水的头部', BC.head);
      add(L, front, HEAD_Y - 1.8, '疏水的尾部', '#8a7a55');
      const few = W < 560; // phones: four labels, not eight
      if (!few) add(L, c, c ? c.leaf * (HEAD_Y - 1.4) : 0, '胆固醇（动物细胞）', BC.chol);
      if (!few) add(L, frontIn, -HEAD_Y, '亲水的头部', BC.head);
      add(Rr, gl, 6.6, '糖链：糖被只在外侧', BC.glycan);
      if (!few) add(Rr, pe, pe ? pe.side * (HEAD_Y + 1.3) : 0, '附着在表面的蛋白质', BC.protein);
      add(Rr, ch, 2.5, '贯穿的蛋白质（通道）', BC.protein);
      if (!few) add(Rr, tm, -1.5, '嵌入的蛋白质', BC.protein);
      // columns just outside the patch silhouette; labels never overlap
      const cs = [];
      [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => [-HEAD_Y - 2, HEAD_Y + 4].forEach((sy) => cs.push(proj(new THREE.Vector3(sx * HALF, sy, sz * HALF))))));
      const minX = Math.min(...cs.map((p) => p[0])), maxX = Math.max(...cs.map((p) => p[0]));
      const gap = fs * 1.9;
      const column = (arr, sideX, align) => {
        g.font = font(fs, { family: 'serif', weight: 600 });
        const tw = Math.max(0, ...arr.map((o) => g.measureText(o.text).width)) + 10;
        sideX = align === 'right' ? Math.max(sideX, tw) : Math.min(sideX, W - tw);
        arr.sort((p, q) => p.y - q.y);
        let last = -1e9;
        arr.forEach((o) => { o.ly = Math.max(o.y, last + gap); last = o.ly; });
        const over = last - (H - 60); if (over > 0) arr.forEach((o) => (o.ly -= over));
        g.font = font(fs, { family: 'serif', weight: 600 }); g.textAlign = align;
        arr.forEach((o) => {
          g.strokeStyle = 'rgba(29,36,34,.5)'; g.lineWidth = 1;
          g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(sideX - (align === 'right' ? -10 : 10), o.ly); g.lineTo(sideX, o.ly); g.stroke();
          g.fillStyle = o.color; g.beginPath(); g.arc(o.x, o.y, 2.6, 0, 7); g.fill();
          g.strokeStyle = 'rgba(243,240,231,.92)'; g.lineWidth = 4; g.strokeText(o.text, sideX + (align === 'right' ? -6 : 6), o.ly + fs * 0.35);
          g.fillText(o.text, sideX + (align === 'right' ? -6 : 6), o.ly + fs * 0.35);
        });
      };
      column(L, minX - 18, 'right');
      column(Rr, maxX + 18, 'left');
      // sides
      const [ox, oy] = proj(new THREE.Vector3(-HALF, HEAD_Y + 6, -HALF)), [ix, iy] = proj(new THREE.Vector3(-HALF, -HEAD_Y - 5, -HALF));
      g.font = font(fs * 0.95, { family: 'sans', weight: 600 }); g.fillStyle = SEM.graphite; g.textAlign = 'left';
      if (V.cut.value > 0.5) {
        g.fillText('细胞外', clamp(ox, 10, W - 80), clamp(oy, 50, H - 60));
        g.fillText('细胞内（细胞质）', clamp(ix, 10, W - 140), clamp(iy, 50, H - 50));
      }
      g.restore();
    }
    if (V.fusion.value > 0.3) {
      const mix = mixingIndex();
      const mins = s.simT * MIN_PER_T;
      g.font = font(fs, { family: 'sans', weight: 600 }); g.textAlign = 'right';
      g.fillStyle = BC.human; g.fillText('● 人细胞膜蛋白（红色荧光标记）', W - 16, 28);
      g.fillStyle = BC.mouse; g.fillText('● 小鼠细胞膜蛋白（绿色荧光标记）', W - 16, 28 + fs * 1.5);
      g.fillStyle = SEM.ink; g.fillText(`融合后 ${Math.round(mins)} min　·　${s.temp} °C　·　混合程度 ${Math.round(mix * 100)}%`, W - 16, 28 + fs * 3);
      if (R.z < 0.5) { g.font = font(fs * 0.85, { family: 'sans' }); g.fillStyle = SEM.graphite; g.fillText('融合细胞有两个细胞核。每个圆点代表一片被荧光抗体标记的膜蛋白。', W - 16, H - 22); }
    }
    g.font = font(fs * 0.9, { family: 'sans' }); g.fillStyle = SEM.graphite; g.textAlign = 'left';
    if (V.fusion.value < 0.3) g.fillText(`温度 ${s.temp} °C　·　相对流动性 ${fmtMob(mobility(s.temp, s.chol))}`, 18, 24);
  }
  // fraction of proteins whose nearest same-colour/other-colour neighbours are mixed (0 separated … 1 mixed)
  function mixingIndex() { return markMixing(); }
  function patchMixing() {
    let other = 0, n = 0;
    proteins.forEach((p) => {
      const near = proteins.filter((o) => o !== p).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).slice(0, 3);
      near.forEach((o) => { n++; if (o.home !== p.home) other++; });
    });
    return clamp((other / Math.max(1, n)) / 0.5, 0, 1);
  }

  // ---------------- time
  let stopT = null;
  function play() {
    store.set({ playing: true });
    if (stopT) return;
    stopT = tick((dt) => {
      const s = store.get();
      if (!s.playing) { stopT = null; return false; }
      const h = dt * motion.scale;
      govern(dt);
      diffuse(h, s); diffuseMarks(h * MIN_PER_T, s);
      store.set({ simT: s.simT + h }, 'clock');
      // the fusion experiment is read at 40 min; stop at 60 min so the scene does not run on unattended
      if (s.view.fusion > 0.5 && (s.simT + h) * MIN_PER_T >= 60) { store.set({ playing: false }); stopT = null; return false; }
      return true;
    });
  }
  function pause() { store.set({ playing: false }); }
  // frame governor: sustained slow frames lower the backing resolution (never the number of molecules)
  function govern(dt) {
    slow = dt > 1 / 28 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 8 && scaleRes > 0.5) { scaleRes = Math.max(0.5, scaleRes - 0.25); slow = 0; fit(); }
  }
  function resetPositions() {
    // fusion starts from separated halves: proteins on the left are "human", on the right "mouse"
    proteins.forEach((p) => { p.home = p.x < 0 ? 'human' : 'mouse'; });
    homeMarks(); store.set({ simT: 0 }, 'reset');
  }

  if (interactive) {
    let drag = null;
    canvas.style.touchAction = 'none'; canvas.style.cursor = 'grab';
    canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, yaw, pitch }; });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      yaw = drag.yaw - (e.clientX - drag.x) * 0.006; pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.005, -0.2, 1.3); draw();
    });
    const end = () => (drag = null);
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  }

  const unsub = store.subscribe((s, ch) => {
    if (ch.includes('view')) Object.keys(V).forEach((k) => V[k].to(s.view[k] ?? 0));
    if (ch.includes('fusionReset')) resetPositions();
    draw();
  });
  fit(); Object.keys(V).forEach((k) => V[k].set(store.get().view[k] ?? 0)); draw();

  return {
    canvas, draw, play, pause,
    toggle() { store.get().playing ? pause() : play(); },
    stepFrame(dir = 1) { if (dir > 0) { diffuse(0.25, store.get()); diffuseMarks(0.25 * MIN_PER_T, store.get()); store.set({ simT: store.get().simT + 0.25 }); } },
    scrub: { get: (s) => clamp(s.temp / 45, 0, 1), set: (f) => ({ temp: Math.round(f * 45) }), label: (s) => `${s.temp} °C` },
    mixing: mixingIndex,
    resize() { fit(); draw(); },
    dispose() { unsub(); ro.disconnect(); renderer.dispose(); wrap.remove(); stopT && stopT(); },
  };
}

export function recordRow(s, inst) {
  return { temp: s.temp, chol: s.chol ? '有' : '无', t: s.simT * 4, mix: inst.mixing ? inst.mixing() * 100 : 0 };
}
export function readouts(s, inst) {
  return [['t', `温度 ${s.temp} °C`, ''], ['a', `相对流动性 ${fmtMob(mobility(s.temp, s.chol))}`, ''], ...(s.view.fusion ? [['v', `混合程度 ${Math.round(inst.mixing() * 100)}%`, '']] : [])];
}
