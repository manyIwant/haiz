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
import { toGeometry, lipidHead, lipidTails, cholesterolPlate, hydroxyl, glycanTree, proteinGeometry, illusMaterial } from './membrane-geo.js';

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
  // illustrative light: warm sky / umber ground and one soft key from the upper left; the gentle rim is in the
  // material (membrane-geo.js). No glow, no fill light (one light less per pixel on software renderers).
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x8c8272, 2.0));
  const key = new THREE.DirectionalLight(0xfffaf2, 1.45); key.position.set(-30, 60, 45); scene.add(key);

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
  const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 100);
  // one shared uniform drives the manner: 0 = molecules, 1 = textbook figure (see membrane-geo.js)
  const schemU = { value: 0 };
  const mat = (hex, o) => illusMaterial(hex, schemU, { clip, ...o });
  const mats = {
    head: mat(BC.head, { rim: 0.22, ink: 0.8, cap: 0.78 }),
    tail: mat(BC.tail, { rim: 0.16, ink: 0.55, cap: 0.85 }),
    chol: mat(BC.chol, { rim: 0.2, ink: 0.7, cap: 0.75 }),
    prot: mat(0xffffff, { rim: 0.26, ink: 0, cap: 0.62, sideCut: true }), // flat silhouette in the schematic // per-instance colour carries the hue (instanceColor multiplies)
    gly: mat(BC.glycan, { rim: 0.2, ink: 0.6, cap: 0.75 }),
  };
  const lipLip = lipids.filter((l) => !l.chol), lipChol = lipids.filter((l) => l.chol);
  const lipStraight = lipLip.filter((l) => !l.kink), lipKink = lipLip.filter((l) => l.kink);
  const IM = (part, m, n) => new THREE.InstancedMesh(toGeometry(part), m, Math.max(1, n));
  const headMesh = IM(lipidHead(q), mats.head, lipLip.length);
  const tailMesh = IM(lipidTails(q, false), mats.tail, lipStraight.length);    // saturated pair
  const kinkMesh = IM(lipidTails(q, true), mats.tail, lipKink.length);         // one cis-unsaturated chain
  const cholMesh = IM(cholesterolPlate(q), mats.chol, lipChol.length);
  const cholHead = IM(hydroxyl(q), mats.head, lipChol.length);
  // proteins: one molecular surface per kind, built once and instanced
  // integral ("tm") proteins alternate between a single-pass glycoprotein and a seven-helix bundle;
  // either kind carries sugar chains when the molecule has them (p.glycan), as real receptors do
  const tmOrder = proteins.filter((p) => p.kind === 'tm');
  const shapeOf = (p) => (p.kind === 'channel' ? 'channel' : p.kind === 'peripheral' ? 'periph' : tmOrder.indexOf(p) % 2 ? 'tm7' : 'glyco');
  const protKinds = {};
  ['channel', 'tm7', 'glyco', 'periph'].forEach((k) => {
    const list = proteins.filter((p) => shapeOf(p) === k);
    if (!list.length) return; // nothing of this shape in this patch: do not build it
    const { geo, anchors } = proteinGeometry(k, q);
    const mesh = new THREE.InstancedMesh(geo, mats.prot, Math.max(1, list.length));
    mesh.count = list.length;
    protKinds[k] = { list, mesh, anchors };
  });
  const protRot = (p) => wrapPi(p.id * 2.39996 + 0.4);
  const periph = protKinds.periph ? protKinds.periph.list : [];
  // sugar chains (glycocalyx) on the outer face only: two trees per glycoprotein, one per glycolipid
  const glyProt = [];
  proteins.filter((p) => p.glycan).forEach((p) => { const K = protKinds[shapeOf(p)]; (K.anchors || []).forEach((a, k) => glyProt.push({ p, a, k })); });
  const glyLip = lipLip.filter((l) => l.glycan);
  const glyMesh = IM(glycanTree('protein', q), mats.gly, glyProt.length); glyMesh.count = glyProt.length;
  const glyLipMesh = IM(glycanTree('lipid', q), mats.gly, glyLip.length); glyLipMesh.count = glyLip.length;
  const molMeshes = [headMesh, tailMesh, kinkMesh, cholMesh, cholHead, ...Object.values(protKinds).map((k) => k.mesh), glyMesh, glyLipMesh];
  const patch = new THREE.Group();
  patch.add(...molMeshes);
  scene.add(patch);
  molMeshes.forEach((m) => { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; });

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
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion();
  const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
  const human = new THREE.Color(BC.human), mouse = new THREE.Color(BC.mouse);
  const wrapPi = (a) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };
  // orientation of a lipid: spin about the normal, a small wobble, flipped upside down in the inner leaflet
  function orient(spin, wobX, wobZ, leaf) {
    qa.setFromAxisAngle(AY, spin);
    qb.setFromAxisAngle(AX, wobX); qc.setFromAxisAngle(AZ, wobZ); qb.multiply(qc);
    tmp.quaternion.copy(qb).multiply(qa);
    if (leaf < 0) tmp.quaternion.premultiply(qc.setFromAxisAngle(AX, Math.PI));
  }
  // Only the section view needs back faces (the flat cut faces) and the clip plane; elsewhere the cheaper
  // front-face-only program runs. Molecules wholly in front of the plane are not drawn at all (zero matrix).
  let cutMode = null;
  const Z0 = new THREE.Matrix4().makeScale(0, 0, 0);
  function setCutMode(on) {
    if (on === cutMode) return;
    cutMode = on;
    Object.values(mats).forEach((m) => { m.side = on ? THREE.DoubleSide : THREE.FrontSide; m.clippingPlanes = on ? [clip] : null; m.needsUpdate = true; });
  }
  function place(s) {
    const sc = smooth(V.schem.value);
    schemU.value = sc;
    // the section plane slides in from the front
    clip.constant = lerp(100, 0.2, smooth(V.cut.value));
    const cz = clip.constant;
    setCutMode(cz < 60);
    const gone = (z, r) => z - r > cz;
    const t = s.simT;
    let si = 0, ki = 0;
    lipLip.forEach((l, i) => {
      const yH = l.leaf * HEAD_Y;
      const wob = Math.sin(t * 3 + l.ph) * 0.06 * (1 - sc);
      // the textbook drawing shows both tails side by side: turn each lipid toward the section plane
      const spin = lerp(wrapPi(l.rot), 0, sc);
      tmp.position.set(l.x, yH, l.z); tmp.scale.setScalar(1);
      orient(spin, (0.05 + wob) * Math.sin(l.rot) * (1 - sc), (0.05 + wob) * Math.cos(l.rot) * (1 - sc), l.leaf);
      tmp.updateMatrix();
      const M = gone(l.z, 0.9) ? Z0 : tmp.matrix;
      headMesh.setMatrixAt(i, M);
      if (l.kink) kinkMesh.setMatrixAt(ki++, M); else tailMesh.setMatrixAt(si++, M);
    });
    lipChol.forEach((l, i) => {
      const yH = l.leaf * (HEAD_Y - 0.5);
      tmp.position.set(l.x, yH, l.z); tmp.scale.setScalar(1);
      orient(lerp(wrapPi(l.rot), 0, sc), 0, 0, l.leaf); tmp.updateMatrix();
      const M = gone(l.z, 0.7) ? Z0 : tmp.matrix;
      cholHead.setMatrixAt(i, M); cholMesh.setMatrixAt(i, M);
    });
    const fus = smooth(V.fusion.value);
    Object.entries(protKinds).forEach(([k, K]) => K.list.forEach((p, i) => {
      tmp.position.set(p.x, k === 'periph' ? p.side * (HEAD_Y + 1.1) : 0, p.z); tmp.scale.setScalar(1);
      orient(lerp(protRot(p), 0, sc), 0, 0, k === 'periph' ? p.side : 1); tmp.updateMatrix();
      K.mesh.setMatrixAt(i, gone(p.z, p.r + 0.9) ? Z0 : tmp.matrix);
      // same hue family for every protein; a slight lightness step keeps neighbours apart
      col.set(BC.protein).offsetHSL(0, 0, k === 'periph' ? 0.08 : k === 'glyco' ? 0.01 : k === 'tm7' ? 0.05 : 0.03).lerp(p.home === 'human' ? human : mouse, fus);
      K.mesh.setColorAt(i, col);
    }));
    const m4 = new THREE.Matrix4(), mA = new THREE.Matrix4();
    glyProt.forEach((b, i) => {
      const p = b.p, sway = Math.sin(t * 1.3 + p.id + b.k * 2) * 0.12 * (1 - sc);
      tmp.position.set(p.x, 0, p.z); tmp.scale.setScalar(1); orient(lerp(protRot(p), 0, sc), 0, 0, 1); tmp.updateMatrix();
      mA.makeRotationFromEuler(new THREE.Euler(sway * 0.6 + (b.k ? 0.12 : -0.1), b.k * 1.9, sway + (b.k ? -0.18 : 0.15))).setPosition(b.a);
      m4.multiplyMatrices(tmp.matrix, mA);
      glyMesh.setMatrixAt(i, gone(p.z, p.r + 1.4) ? Z0 : m4);
    });
    glyLip.forEach((l, i) => {
      const sway = Math.sin(t * 1.3 + l.ph) * 0.12 * (1 - sc);
      tmp.position.set(l.x, HEAD_Y + 0.28, l.z); tmp.scale.setScalar(1);
      orient(lerp(wrapPi(l.rot), 0, sc), sway * 0.6, sway, 1); tmp.updateMatrix();
      glyLipMesh.setMatrixAt(i, gone(l.z, 1.3) ? Z0 : tmp.matrix);
    });
    molMeshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    const fz = smooth(V.fusion.value) * (1 - smooth(clamp(V.zoom.value / 0.5, 0, 1)));
    markMesh.visible = fz > 0.02;
    if (markMesh.visible) marks.forEach((m, i) => { tmp.position.copy(m.v).multiplyScalar(CELL_R * 1.004); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(CELL_R * 0.022 * fz); tmp.updateMatrix(); markMesh.setMatrixAt(i, tmp.matrix); });
    markMesh.instanceMatrix.needsUpdate = true;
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
    // leave room at both sides for the label columns, so labels never have to sit on the molecules
    const Wc = renderer.domElement.clientWidth || 600, lw = Math.min(150, Wc * 0.24) * smooth(clamp(V.labels.value, 0, 1));
    const hfL = 2 * Math.atan(Math.tan(hf / 2) * Math.max(0.4, (Wc - 2 * lw) / Wc));
    const dPatch = (HALF * 1.45) / Math.tan(Math.min(vf, hfL) / 2);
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
