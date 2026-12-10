// Cell membrane · procedural molecular geometry (built once, then instanced by membrane.js).
//
// Nothing here is loaded from a structure file: every shape is generated from a few numbers.
//   proteins     pseudo-atoms laid along α-helix axes (backbone + side-chain beads, 3.6 residues per turn,
//                0.15 nm rise) are summed into a smooth "blobby" field and meshed with naive surface nets;
//                vertex shading darkens grooves and pores from the field itself (no post pass)
//   lipids       a flattened head bead with a glycerol neck; two tapering tails, one with a cis kink
//   cholesterol  a rigid plate of four fused rings (6-6-6-5) with a small hydroxyl bead and a short tail
//   glycans      branched trees of slightly irregular hexagonal beads
// Every geometry also carries the textbook ("schematic") shape of the same vertices: attributes
// schemPos / schemNormal. The material blends position → schemPos with one uniform, so the drawing
// can slide continuously from molecule to textbook figure without moving any molecule.

import * as THREE from '../../vendor/three/three.module.min.js';

const V3 = THREE.Vector3;
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- parts (plain arrays → one BufferGeometry)
const part = () => ({ pos: [], ao: [], sp: [], idx: [], nor: null, sn: null });
function computeNormals(pos, idx) {
  const n = new Float32Array(pos.length);
  const a = new V3(), b = new V3(), c = new V3(), e1 = new V3(), e2 = new V3();
  for (let i = 0; i < idx.length; i += 3) {
    const i0 = idx[i] * 3, i1 = idx[i + 1] * 3, i2 = idx[i + 2] * 3;
    a.fromArray(pos, i0); b.fromArray(pos, i1); c.fromArray(pos, i2);
    e1.subVectors(b, a); e2.subVectors(c, a); e1.cross(e2); // area-weighted
    for (const k of [i0, i1, i2]) { n[k] += e1.x; n[k + 1] += e1.y; n[k + 2] += e1.z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return Array.from(n);
}
function finish(p) {
  if (!p.nor) p.nor = computeNormals(p.pos, p.idx);
  if (!p.sn) p.sn = computeNormals(p.sp, p.idx);
  return p;
}
function merge(...ps) {
  const o = part(); o.nor = []; o.sn = [];
  ps.forEach((p) => {
    finish(p);
    const base = o.pos.length / 3;
    o.pos.push(...p.pos); o.nor.push(...p.nor); o.ao.push(...p.ao); o.sp.push(...p.sp); o.sn.push(...p.sn);
    for (const i of p.idx) o.idx.push(i + base);
  });
  return o;
}
function transformPart(p, m) {
  finish(p);
  const nm = new THREE.Matrix3().getNormalMatrix(m), v = new V3();
  for (const [P, N] of [[p.pos, p.nor], [p.sp, p.sn]]) {
    for (let i = 0; i < P.length; i += 3) {
      v.fromArray(P, i).applyMatrix4(m); P[i] = v.x; P[i + 1] = v.y; P[i + 2] = v.z;
      v.fromArray(N, i).applyMatrix3(nm).normalize(); N[i] = v.x; N[i + 1] = v.y; N[i + 2] = v.z;
    }
  }
  return p;
}
export function toGeometry(p) {
  finish(p);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
  g.setAttribute('aAO', new THREE.Float32BufferAttribute(p.ao, 1));
  g.setAttribute('schemPos', new THREE.Float32BufferAttribute(p.sp, 3));
  g.setAttribute('schemNormal', new THREE.Float32BufferAttribute(p.sn, 3));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(p.side || new Array(p.pos.length / 3).fill(1), 1));
  g.setIndex(p.idx);
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- sweeps (lathes, tubes, beads)
// rings: [{ c: V3, u: V3, v: V3, r }] ; srings: the schematic rings, same count. r = 0 makes a pole.
function sweep(rings, segs, srings = rings, aoOf = () => 1) {
  const p = part();
  const ringIdx = [];
  const emit = (R, S, i) => {
    const ids = [];
    if (R.r === 0) {
      const id = p.pos.length / 3;
      p.pos.push(R.c.x, R.c.y, R.c.z); p.sp.push(S.c.x, S.c.y, S.c.z); p.ao.push(aoOf(i, 0));
      for (let j = 0; j < segs; j++) ids.push(id);
      return ids;
    }
    for (let j = 0; j < segs; j++) {
      const t = (j / segs) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const id = p.pos.length / 3;
      p.pos.push(R.c.x + (R.u.x * c + R.v.x * s) * R.r, R.c.y + (R.u.y * c + R.v.y * s) * R.r, R.c.z + (R.u.z * c + R.v.z * s) * R.r);
      p.sp.push(S.c.x + (S.u.x * c + S.v.x * s) * S.r, S.c.y + (S.u.y * c + S.v.y * s) * S.r, S.c.z + (S.u.z * c + S.v.z * s) * S.r);
      p.ao.push(aoOf(i, j));
      ids.push(id);
    }
    return ids;
  };
  rings.forEach((R, i) => ringIdx.push(emit(R, srings[i], i)));
  const w = new V3(), d = new V3();
  for (let i = 0; i + 1 < rings.length; i++) {
    const A = rings[i], B = rings[i + 1];
    const U = A.r ? A : B;
    w.crossVectors(U.u, U.v); d.subVectors(B.c, A.c);
    const flip = d.dot(w) < 0;
    for (let j = 0; j < segs; j++) {
      const jn = (j + 1) % segs;
      const a = ringIdx[i][j], b = ringIdx[i][jn], c = ringIdx[i + 1][j], e = ringIdx[i + 1][jn];
      const tri = (x, y, z) => (flip ? p.idx.push(x, z, y) : p.idx.push(x, y, z));
      if (A.r !== 0) tri(a, b, c);
      if (B.r !== 0) tri(b, e, c);
    }
  }
  return p;
}
const yRing = (y, r) => ({ c: new V3(0, y, 0), u: new V3(1, 0, 0), v: new V3(0, 0, 1), r });
// rings along a polyline (points in the xy plane), radii per point
function pathRings(pts, radii) {
  return pts.map((P, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const w = new V3().subVectors(b, a).normalize();
    const u = new V3(0, 0, 1), v = new V3().crossVectors(w, u).normalize();
    return { c: P.clone(), u, v, r: radii[i] };
  });
}

// ---------------------------------------------------------------- phospholipid
// head: slightly flattened bead (choline-phosphate) on a glycerol neck; origin = head centre, tails go −y.
export function lipidHead(q) {
  const prof = q === 0
    ? [[0, 0.35], [0.3, 0.27], [0.45, 0.05], [0.4, -0.17], [0.22, -0.34], [0.17, -0.46], [0.21, -0.6], [0, -0.74]]
    : [[0, 0.35], [0.22, 0.31], [0.38, 0.2], [0.455, 0.03], [0.43, -0.12], [0.33, -0.27], [0.2, -0.42], [0.22, -0.52], [0.23, -0.6], [0.15, -0.72], [0, -0.77]];
  const segs = q === 0 ? 10 : 12;
  const rings = prof.map(([r, y]) => yRing(y, r));
  const srings = prof.map(([r, y]) => { const l = Math.hypot(r, y) || 1; return yRing((y / l) * 0.5, (r / l) * 0.5); });
  return sweep(rings, segs, srings, (i) => 0.8 + 0.2 * sstep(-0.5, -0.15, prof[i][1]));
}
// two acyl tails from the glycerol; kinked = one cis double bond in the sn-2 chain
export function lipidTails(q, kinked) {
  const segs = q === 0 ? 4 : q === 1 ? 6 : 7;
  const out = [];
  [-1, 1].forEach((side) => {
    const x0 = side * 0.19;
    let pts, radii;
    if (kinked && side === 1) {
      // straight to ~C9, a 30° cis bend outward, then back down roughly parallel
      pts = [[x0, -0.55], [x0, -0.62], [x0, -1.25], [x0 + 0.02, -1.55], [x0 + 0.2, -1.88], [x0 + 0.27, -2.12], [x0 + 0.3, -2.65], [x0 + 0.32, -3.0], [x0 + 0.32, -3.07]];
      radii = [0, 0.125, 0.118, 0.113, 0.108, 0.1, 0.085, 0.055, 0];
    } else {
      pts = [[x0, -0.55], [x0, -0.62], [x0, -1.6], [x0 + side * 0.03, -2.6], [x0 + side * 0.03, -3.38], [x0 + side * 0.03, -3.47]];
      radii = [0, 0.125, 0.115, 0.095, 0.058, 0];
    }
    if (q === 0) { // fewer rings on the light tier; keep the bend
      const keep = kinked && side === 1 ? [0, 1, 3, 4, 5, 7, 8] : [0, 1, 3, 4, 5];
      pts = keep.map((i) => pts[i]); radii = keep.map((i) => radii[i]);
    }
    const P = pts.map(([x, y]) => new V3(x, y, 0));
    // schematic: a straight thin line at the same x, rings spread by arc length
    const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + P[i].distanceTo(P[i - 1]));
    const S = L.map((l) => new V3(x0, -0.45 - (l / L[L.length - 1]) * 2.95, 0));
    const sr = radii.map((r) => (r ? 0.055 : 0));
    out.push(sweep(pathRings(P, radii), segs, pathRings(S, sr), (i) => 1 - 0.3 * sstep(-0.6, -3.3, P[i].y)));
  });
  return merge(...out);
}

// ---------------------------------------------------------------- cholesterol
// four fused rings (A, B, C six-membered; D five-membered) as a thin rigid plate; long axis along −y.
export function cholesterolPlate(q) {
  const s = 0.2; // ring bond length, drawn ~1.4× the real 0.14 nm so the rings read at lesson scale
  const ngonOnEdge = (p, qv, n, outward) => {
    // regular n-gon on edge p→q, on the side given by outward (a 2D vector)
    const mid = p.clone().add(qv).multiplyScalar(0.5);
    const ap = s / (2 * Math.tan(Math.PI / n));
    const c = mid.clone().add(outward.clone().normalize().multiplyScalar(ap));
    const R = s / (2 * Math.sin(Math.PI / n));
    const a0 = Math.atan2(p.y - c.y, p.x - c.x);
    const dir = Math.sign((qv.x - c.x) * (p.y - c.y) - (qv.y - c.y) * (p.x - c.x)) || 1;
    const pts = []; for (let k = 0; k < n; k++) { const a = a0 - dir * (k * 2 * Math.PI) / n; pts.push(new THREE.Vector2(c.x + Math.cos(a) * R, c.y + Math.sin(a) * R)); }
    return { c, pts };
  };
  // ring A: pointy-top hexagon at origin
  const hexA = { c: new THREE.Vector2(0, 0), pts: [] };
  for (let k = 0; k < 6; k++) { const a = Math.PI / 2 + (k * Math.PI) / 3; hexA.pts.push(new THREE.Vector2(Math.cos(a) * s, Math.sin(a) * s)); }
  const nextOn = (ring, k, n) => {
    const p = ring.pts[k], qv = ring.pts[(k + 1) % ring.pts.length];
    const mid = p.clone().add(qv).multiplyScalar(0.5);
    return ngonOnEdge(p, qv, n, mid.clone().sub(ring.c));
  };
  const B = nextOn(hexA, 4, 6);  // fused to the lower-right of A
  const kC = B.pts.findIndex((_, k) => { const p = B.pts[k], qv = B.pts[(k + 1) % 6]; const m = p.clone().add(qv).multiplyScalar(0.5).sub(B.c); return m.x > 0.05 && m.y < -0.05 && m.y > -0.2; });
  const C = nextOn(B, kC < 0 ? 4 : kC, 6);
  let best = 0, bv = -1e9;
  C.pts.forEach((p, k) => { const m = p.clone().add(C.pts[(k + 1) % 6]).multiplyScalar(0.5).sub(C.c); const sc = m.x * 0.4 - m.y; if (sc > bv) { bv = sc; best = k; } });
  const D = nextOn(C, best, 5);
  const rings = [hexA, B, C, D];
  // lay the long axis A→D along −y
  const ax = D.c.clone().sub(hexA.c), rot = -Math.PI / 2 - Math.atan2(ax.y, ax.x);
  const R2 = (v) => new THREE.Vector2(v.x * Math.cos(rot) - v.y * Math.sin(rot), v.x * Math.sin(rot) + v.y * Math.cos(rot));
  const parts = [];
  const depth = 0.1;
  rings.forEach((rg) => {
    const pts = rg.pts.map(R2), c = R2(rg.c);
    const shape = new THREE.Shape(pts.map((p) => p.clone().sub(c).multiplyScalar(1.3).add(c)));
    const hole = new THREE.Path(pts.map((p) => p.clone().sub(c).multiplyScalar(0.42).add(c)).reverse());
    if (q > 0) shape.holes.push(hole); // light tier: solid ring plate, no ring holes
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: q > 0, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 1, curveSegments: 1 });
    g.translate(0, 0, -depth / 2);
    const pa = g.attributes.position.array, na = g.attributes.normal.array;
    const p = part();
    p.pos = Array.from(pa); p.nor = Array.from(na); p.sp = Array.from(pa); p.sn = Array.from(na);
    p.ao = new Array(pa.length / 3).fill(1); p.idx = [...Array(pa.length / 3).keys()];
    parts.push(p);
  });
  // where ring A's top and ring D's bottom sit after the rotation
  let top = -1e9, bottom = 1e9, botX = 0;
  rings.forEach((rg) => rg.pts.map(R2).forEach((p) => { if (p.y > top) top = p.y; if (p.y < bottom) { bottom = p.y; botX = p.x; } }));
  // the iso-octyl tail, with its branching methyl
  const tailPts = [[botX, bottom + 0.05], [botX + 0.05, bottom - 0.2], [botX, bottom - 0.42], [botX + 0.06, bottom - 0.62], [botX + 0.03, bottom - 0.8]].map(([x, y]) => new V3(x, y, 0));
  const tseg = q === 0 ? 4 : 6;
  parts.push(sweep(pathRings([tailPts[0], ...tailPts], [0, 0.08, 0.075, 0.07, 0.06, 0]), tseg));
  const br = [new V3(botX + 0.06, bottom - 0.6, 0), new V3(botX + 0.2, bottom - 0.72, 0), new V3(botX + 0.24, bottom - 0.76, 0)];
  parts.push(sweep(pathRings(br, [0, 0.055, 0]), tseg));
  // two angular methyls on the β face (the "rough" face of the plate)
  if (q > 0) [[0.03, top - 0.32], [-0.02, top - 0.72]].forEach(([x, y]) => parts.push(bead(0.07, new V3(x, y, 0.09), q === 0 ? 5 : 6, 0)));
  const p = merge(...parts);
  // hydroxyl bead sits at the origin; the plate hangs below it
  transformPart(p, new THREE.Matrix4().makeTranslation(0, -top - 0.12, 0));
  // textbook manner: a slim rounded rod (flattened capsule) from just under the hydroxyl to the tail end
  const y0 = -0.2, y1 = bottom - 0.8 - top - 0.12 + 0.1;
  return projectTo(p, (x, y, z) => { const yy = Math.min(y0, Math.max(y1, y)); return Math.hypot(x, (y - yy), z) - 0.2; });
}
export function hydroxyl(q) { return bead(0.17, new V3(0, 0, 0), q === 0 ? 7 : 9, 0, true); }

// a small round bead (sphere-like sweep) — used for methyls and the hydroxyl
function bead(r, c, segs, jitter = 0, round = true) {
  const n = round ? Math.max(4, Math.round(segs * 0.6)) : 3;
  const rings = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; rings.push(yRing(c.y + Math.cos(a) * r, i === 0 || i === n ? 0 : Math.sin(a) * r)); }
  rings.forEach((R) => { R.c.x += c.x; R.c.z += c.z; });
  return sweep(rings, segs);
}

// ---------------------------------------------------------------- glycans
// oligosaccharide trees of hexagonal-ish beads joined by thin glycosidic links; origin = attachment point
function sugar(c, seed, segs = 6) {
  const r = 0.16, h = 0.09;
  const rings = [yRing(h, 0), yRing(h, r * 0.82), yRing(0, r), yRing(-h, r * 0.82), yRing(-h, 0)];
  const p = sweep(rings, segs, rings, () => 1);
  // slightly irregular: each corner pushed in or out a little (deterministic, per bead)
  for (let i = 0; i < p.pos.length; i += 3) {
    const k = Math.round(Math.atan2(p.pos[i + 2], p.pos[i]) / (Math.PI / 3));
    const f = 1 + 0.16 * (hash(seed * 7.3 + k) - 0.5);
    p.pos[i] *= f; p.pos[i + 2] *= f; p.sp[i] *= f; p.sp[i + 2] *= f;
  }
  // ring plane roughly facing the viewer, tumbled a little
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI / 2 + (hash(seed) - 0.5) * 0.7, (hash(seed + 3) - 0.5) * 0.8, hash(seed + 5) * Math.PI));
  m.setPosition(c);
  return transformPart(p, m);
}
function link(a, b) {
  const pts = [a, b];
  const p = sweep(pathRings(pts, [0.045, 0.045]), 4, undefined, () => 0.78);
  return p;
}
export function glycanTree(kind, q) {
  // N-glycan-like (complex, biantennary + core fucose) on proteins; a short branched chain on glycolipids
  const T = kind === 'protein'
    ? [[0, 0.16, 0, -1], [0.02, 0.55, 0.02, 0], [0, 0.93, 0, 1], [-0.33, 1.22, 0.05, 2], [0.36, 1.24, -0.04, 2], [-0.47, 1.6, 0.1, 3], [0.52, 1.62, -0.06, 4], [-0.52, 1.98, 0.12, 5], [0.62, 1.99, -0.02, 6], [0.34, 0.12, 0.12, 0]]
    : [[0, 0.16, 0, -1], [0.02, 0.53, 0, 0], [-0.28, 0.83, 0.04, 1], [0.3, 0.86, -0.04, 1], [-0.34, 1.21, 0.06, 2]];
  const C = T.map(([x, y, z]) => new V3(x, y, z));
  const parts = [];
  T.forEach(([, , , parent], i) => {
    if (parent >= 0) parts.push(link(C[parent], C[i]));
    else parts.push(link(new V3(0, -0.15, 0), C[i]));
  });
  C.forEach((c, i) => parts.push(sugar(c, i + (kind === 'protein' ? 11 : 37), 6)));
  return merge(...parts);
}

// ---------------------------------------------------------------- proteins: pseudo-atoms → blobby surface
// a helix from a to b: one backbone bead and one side-chain bead per residue
function helix(atoms, a, b, { phase = 0, seed = 0, side = 0.4, rs = 0.29, rb = 0.25 } = {}) {
  const axis = new V3().subVectors(b, a), L = axis.length(); axis.normalize();
  const u = new V3(1, 0, 0); if (Math.abs(axis.x) > 0.9) u.set(0, 0, 1);
  u.sub(axis.clone().multiplyScalar(u.dot(axis))).normalize();
  const v = new V3().crossVectors(axis, u);
  const n = Math.max(2, Math.round(L / 0.15));
  for (let i = 0; i <= n; i++) {
    const c = a.clone().addScaledVector(axis, (i / n) * L), t = phase + i * 1.745;
    const dx = Math.cos(t), dy = Math.sin(t);
    atoms.push({ c: c.clone().addScaledVector(u, dx * 0.16).addScaledVector(v, dy * 0.16), r: rb });
    const h = hash(seed * 31.7 + i);
    atoms.push({ c: c.clone().addScaledVector(u, dx * side).addScaledVector(v, dy * side), r: rs * (0.72 + 0.5 * h) });
  }
}
// a loop of beads between two points, bulging along dir
function loop(atoms, a, b, bulge, r = 0.3) {
  const L = a.distanceTo(b), n = Math.max(2, Math.round(L / 0.3));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const c = a.clone().lerp(b, t).addScaledVector(bulge, Math.sin(Math.PI * t));
    atoms.push({ c, r: r * (0.85 + 0.3 * hash(i * 3.1 + a.x)) });
  }
}

function surfaceNets(atoms, step, { B = 1.6, T = 1 } = {}) {
  const lo = new V3(1e9, 1e9, 1e9), hi = new V3(-1e9, -1e9, -1e9);
  atoms.forEach((a) => { lo.min(a.c.clone().subScalar(a.r * 2 + 0.3)); hi.max(a.c.clone().addScalar(a.r * 2 + 0.3)); });
  const nx = Math.ceil((hi.x - lo.x) / step) + 1, ny = Math.ceil((hi.y - lo.y) / step) + 1, nz = Math.ceil((hi.z - lo.z) / step) + 1;
  const F = new Float32Array(nx * ny * nz);
  const id = (i, j, k) => i + nx * (j + ny * k);
  const cut = Math.sqrt(1 + 5.5 / B);
  atoms.forEach(({ c, r }) => {
    const rc = r * cut, ir2 = 1 / (r * r);
    const i0 = Math.max(0, Math.floor((c.x - rc - lo.x) / step)), i1 = Math.min(nx - 1, Math.ceil((c.x + rc - lo.x) / step));
    const j0 = Math.max(0, Math.floor((c.y - rc - lo.y) / step)), j1 = Math.min(ny - 1, Math.ceil((c.y + rc - lo.y) / step));
    const k0 = Math.max(0, Math.floor((c.z - rc - lo.z) / step)), k1 = Math.min(nz - 1, Math.ceil((c.z + rc - lo.z) / step));
    for (let k = k0; k <= k1; k++) { const z = lo.z + k * step - c.z;
      for (let j = j0; j <= j1; j++) { const y = lo.y + j * step - c.y, yz = y * y + z * z;
        for (let i = i0; i <= i1; i++) { const x = lo.x + i * step - c.x, d2 = (x * x + yz) * ir2;
          if (d2 < cut * cut) F[id(i, j, k)] += Math.exp(-B * (d2 - 1));
        } } }
  });
  const sample = (x, y, z) => {
    const fx = (x - lo.x) / step, fy = (y - lo.y) / step, fz = (z - lo.z) / step;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) return 0;
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), tx = fx - i, ty = fy - j, tz = fz - k;
    const g = (a, b, c) => F[id(i + a, j + b, k + c)];
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(g(0, 0, 0), g(1, 0, 0), tx), l(g(0, 1, 0), g(1, 1, 0), tx), ty), l(l(g(0, 0, 1), g(1, 0, 1), tx), l(g(0, 1, 1), g(1, 1, 1), tx), ty), tz);
  };
  // one vertex per cell that straddles the surface: the mean of its edge crossings
  const cellV = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let inside = 0;
    for (let o = 0; o < 8; o++) { cv[o] = F[id(i + (o & 1), j + ((o >> 1) & 1), k + ((o >> 2) & 1))]; if (cv[o] > T) inside++; }
    if (inside === 0 || inside === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      if ((cv[a] > T) === (cv[b] > T)) continue;
      const t = (T - cv[a]) / (cv[b] - cv[a]);
      sx += (a & 1) + (((b & 1) - (a & 1)) * t); sy += ((a >> 1) & 1) + ((((b >> 1) & 1) - ((a >> 1) & 1)) * t); sz += ((a >> 2) & 1) + ((((b >> 2) & 1) - ((a >> 2) & 1)) * t); n++;
    }
    cellV[id(i, j, k)] = pos.length / 3;
    pos.push(lo.x + (i + sx / n) * step, lo.y + (j + sy / n) * step, lo.z + (k + sz / n) * step);
  }
  const idx = [];
  const quad = (a, b, c, d, out) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (out) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const f0 = F[id(i, j, k)] > T;
    if (f0 !== (F[id(i + 1, j, k)] > T)) quad(cellV[id(i, j - 1, k - 1)], cellV[id(i, j, k - 1)], cellV[id(i, j, k)], cellV[id(i, j - 1, k)], f0);
    if (f0 !== (F[id(i, j + 1, k)] > T)) quad(cellV[id(i - 1, j, k - 1)], cellV[id(i - 1, j, k)], cellV[id(i, j, k)], cellV[id(i, j, k - 1)], f0);
    if (f0 !== (F[id(i, j, k + 1)] > T)) quad(cellV[id(i - 1, j - 1, k)], cellV[id(i, j - 1, k)], cellV[id(i, j, k)], cellV[id(i - 1, j, k)], f0);
  }
  // normals from the field gradient; cavity shading from how much field lies just outside each vertex
  const nor = [], ao = [];
  const h = step * 0.5;
  for (let v = 0; v < pos.length; v += 3) {
    const x = pos[v], y = pos[v + 1], z = pos[v + 2];
    let gx = sample(x - h, y, z) - sample(x + h, y, z), gy = sample(x, y - h, z) - sample(x, y + h, z), gz = sample(x, y, z - h) - sample(x, y, z + h);
    const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
    nor.push(gx, gy, gz);
    let occ = 0;
    [[0.3, 0.35], [0.65, 0.35], [1.2, 0.3]].forEach(([d, w]) => { occ += w * Math.min(1.5, sample(x + gx * d, y + gy * d, z + gz * d) / T); });
    ao.push(1 - 0.5 * sstep(0.02, 0.8, occ));
  }
  return { pos, nor, ao, idx };
}

// project every vertex onto a smooth implicit shape (the textbook outline of the same protein)
function projectTo(p, f, fFor = null) {
  const e = 0.01, v = new V3(), g = new V3();
  const grad = (x, y, z) => g.set(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).multiplyScalar(1 / (2 * e));
  p.sp = []; p.sn = [];
  for (let i = 0; i < p.pos.length; i += 3) {
    v.fromArray(p.pos, i);
    if (fFor) f = fFor(v.x, v.y, v.z);
    for (let it = 0; it < 7; it++) { const d = f(v.x, v.y, v.z); grad(v.x, v.y, v.z); const l2 = g.lengthSq() || 1; v.addScaledVector(g, -d / l2); }
    grad(v.x, v.y, v.z).normalize();
    p.sp.push(v.x, v.y, v.z); p.sn.push(g.x, g.y, g.z);
  }
  return p;
}
const roundCyl = (rad, y, R, h, rr) => { const dx = rad - R + rr, dy = Math.abs(y) - h + rr; return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - rr; };
const ellip = (x, y, z, a, b, c) => { const k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c)); return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(a, b, c); };
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

const V = (x, y, z) => new V3(x, y, z);
// shapes (local frame: y = membrane normal, outside is +y, origin on the protein axis at the bilayer centre)
const SHAPES = {
  // multi-pass channel: four subunits round a central water-filled pore (silhouette after tetrameric channels)
  channel() {
    const A = [];
    for (let s = 0; s < 4; s++) {
      const a = (s * Math.PI) / 2 + 0.3;
      const P = (r, ang, y) => V(Math.cos(ang) * r, y, Math.sin(ang) * r);
      // pore-lining helix: an inverted teepee, narrow at the cytoplasmic gate
      helix(A, P(1.02, a - 0.25, -4.2), P(1.3, a + 0.2, 4.1), { phase: s, seed: s * 5 + 1 });
      helix(A, P(1.68, a + 0.45, 4.2), P(1.6, a + 0.05, -4.3), { phase: s + 1, seed: s * 5 + 2 });
      helix(A, P(1.58, a - 0.52, -4.1), P(1.72, a - 0.18, 4.0), { phase: s + 2, seed: s * 5 + 3 });
      // short pore helix pointing into the vestibule (selectivity-filter region)
      helix(A, P(1.65, a - 0.1, 3.1), P(1.2, a + 0.05, 2.3), { phase: s, seed: s * 5 + 4, side: 0.36, rs: 0.26 });
      // extracellular turret loop: forms the crater rim around the pore mouth
      loop(A, P(1.32, a + 0.22, 4.15), P(1.68, a + 0.5, 4.25), V(Math.cos(a + 0.35) * 0.4, 0.3, Math.sin(a + 0.35) * 0.4));
      loop(A, P(1.72, a - 0.2, 4.05), P(1.38, a - 0.75, 4.15), V(0, 0.25, 0));
      // cytoplasmic loops
      loop(A, P(1.02, a - 0.25, -4.25), P(1.6, a + 0.05, -4.35), V(Math.cos(a), -1.3, Math.sin(a)).multiplyScalar(0.4));
      loop(A, P(1.58, a - 0.52, -4.15), P(1.62, a - 1.15, -4.3), V(0, -0.45, 0));
    }
    // textbook manner: a rounded block split by a slot — the "two halves and a channel" drawing
    // each vertex goes to the half it belongs to; faces that would bridge the slot fade out (aSide)
    const half = (sd) => (x, y, z) => smax(roundCyl(Math.hypot(x, z), y, 2.0, 4.6, 0.7), 0.36 + sd * x, 0.2);
    return { atoms: A, schemFor: (x) => half(x < 0 ? 1 : -1), side: (x) => (x < 0 ? -1 : 1) };
  },
  // seven-helix bundle (multi-pass, after receptors such as bacteriorhodopsin / GPCRs)
  tm7() {
    const A = [];
    const ends = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.25 * Math.sin(i * 2.1), r = 0.9 + 0.12 * Math.sin(i * 1.7);
      const tilt = (i % 2 ? 1 : -1) * (0.32 + 0.1 * Math.cos(i));
      const t = V(-Math.sin(a), 0, Math.cos(a));
      const c = V(Math.cos(a) * r, 0, Math.sin(a) * r);
      const yT = 4.1 + 0.35 * hash(i), yB = -4.05 - 0.35 * hash(i + 9);
      const bot = c.clone().addScaledVector(t, -tilt).setY(yB), top = c.clone().addScaledVector(t, tilt).setY(yT);
      const [s0, s1] = i % 2 ? [top, bot] : [bot, top];
      helix(A, s0, s1, { phase: i * 1.3, seed: 40 + i });
      ends.push([s0, s1]);
    }
    for (let i = 0; i < 6; i++) { const e = ends[i][1], s = ends[i + 1][0]; const up = e.y > 0 ? 1 : -1; const out = e.clone().add(s).setY(0).normalize(); loop(A, e, s, out.multiplyScalar(0.35).setY(up * 0.55)); }
    // N-terminal tail on the outside, C-terminal helix 8 lying along the inner surface
    loop(A, ends[0][0], ends[0][0].clone().add(V(0.5, -0.4, 0.6)), V(0, -0.2, 0));
    helix(A, V(0.9, -4.15, -0.6), V(-0.4, -4.35, -1.25), { seed: 60, side: 0.36 });
    return { atoms: A, schem: (x, y, z) => roundCyl(Math.hypot(x, z), y, 1.45, 4.55, 1.05), anchors: [V(0.55, 0, 0.55), V(-0.75, 0, -0.2)] };
  },
  // glycoprotein: a single-pass helix dimer (after glycophorin A) carrying an extracellular domain
  glyco() {
    const A = [];
    helix(A, V(-0.5, -4.2, -0.15), V(0.32, 4.2, 0.2), { seed: 70 });
    helix(A, V(0.5, -4.2, 0.15), V(-0.32, 4.2, -0.2), { phase: 1.5, seed: 71 });
    // juxtamembrane basic residues on the inner surface
    loop(A, V(-0.5, -4.25, -0.15), V(-1.25, -4.2, 0.55), V(0, -0.35, 0), 0.32);
    loop(A, V(0.5, -4.25, 0.15), V(1.3, -4.15, -0.5), V(0, -0.35, 0), 0.32);
    // extracellular domain: a compact cluster of short helices
    const D = [[V(-1.15, 4.6, -0.5), V(-0.2, 5.95, -0.8)], [V(0.1, 4.55, -1.1), V(1.15, 5.7, -0.3)], [V(1.2, 4.7, 0.5), V(0.1, 5.9, 0.95)], [V(-0.4, 4.6, 1.1), V(-1.25, 5.55, 0.15)], [V(-0.5, 6.15, 0.2), V(0.6, 6.2, -0.1)]];
    D.forEach(([a, b], i) => helix(A, a, b, { phase: i, seed: 80 + i, side: 0.38 }));
    loop(A, V(0.32, 4.2, 0.2), V(-0.2, 4.7, 0.6), V(0.3, 0, 0));
    return { atoms: A, schem: (x, y, z) => smin(roundCyl(Math.hypot(x, z), y + 0.2, 0.72, 4.3, 0.5), ellip(x, y - 5.35, z, 1.55, 0.95, 1.55), 0.8), anchors: [V(-0.55, 0, 0.35), V(0.7, 0, -0.35)] };
  },
  // peripheral protein: a flat globular domain that rests on the membrane surface (after annexin-like folds)
  periph() {
    const A = [];
    for (let d = 0; d < 4; d++) {
      const a = (d * Math.PI) / 2 + 0.6, c = V(Math.cos(a) * 0.68, 0, Math.sin(a) * 0.68);
      for (let k = 0; k < 3; k++) {
        const ang = a + k * 1.1 + d, y = -0.45 + k * 0.42;
        const dir = V(Math.cos(ang), (k - 1) * 0.15, Math.sin(ang)).multiplyScalar(0.55);
        helix(A, c.clone().sub(dir).setY(y), c.clone().add(dir).setY(y + 0.05), { phase: d + k, seed: 90 + d * 3 + k, side: 0.36, rs: 0.28 });
      }
    }
    return { atoms: A, schem: (x, y, z) => ellip(x, y - 0.05, z, 1.5, 0.82, 1.5) };
  },
};

// builds one protein geometry; step sets the surface resolution (nm)
export function proteinGeometry(kind, q) {
  const step = q >= 2 ? 0.13 : q === 1 ? 0.15 : 0.24;
  const S = SHAPES[kind]();
  const m = surfaceNets(S.atoms, step);
  const p = part();
  p.pos = m.pos; p.nor = m.nor; p.ao = m.ao; p.idx = m.idx;
  projectTo(p, S.schem, S.schemFor);
  if (S.side) { p.side = []; for (let i = 0; i < p.pos.length; i += 3) p.side.push(S.side(p.pos[i], p.pos[i + 1], p.pos[i + 2])); }
  const geo = toGeometry(p);
  let anchors = null;
  if (S.anchors) {
    // glycan attachment: the highest surface point above each anchor (x, z)
    anchors = S.anchors.map((a) => {
      let y = -1e9;
      for (let i = 0; i < m.pos.length; i += 3) if (Math.hypot(m.pos[i] - a.x, m.pos[i + 2] - a.z) < 0.25 && m.pos[i + 1] > y) y = m.pos[i + 1];
      return V(a.x, y - 0.1, a.z);
    });
  }
  return { geo, anchors };
}

export const buildGeometry = (p) => toGeometry(p);

// ---------------------------------------------------------------- illustrative material
// Lambert + hemisphere/key lights, a gentle rim, cavity shading from aAO; the schematic manner blends
// to flat printed colour with an ink edge. Back faces (seen through the section plane) draw as a flat cut face.
export function illusMaterial(hex, schemU, { rim = 0.2, ink = 0.85, cap = 0.7, clip = null, sideCut = false } = {}) {
  const m = new THREE.MeshLambertMaterial({ color: hex, side: THREE.DoubleSide });
  if (clip) m.clippingPlanes = [clip];
  if (sideCut) m.defines = { SIDE_CUT: '' };
  const U = { uRim: { value: rim }, uInk: { value: ink }, uCap: { value: cap } };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSchem = schemU; Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 schemPos;\nattribute vec3 schemNormal;\nattribute float aAO;\nattribute float aSide;\nuniform float uSchem;\nvarying float vAO;\nvarying float vSide;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(mix(normal, schemNormal, uSchem));')
      .replace('#include <begin_vertex>', 'vec3 transformed = mix(position, schemPos, uSchem);\nvAO = mix(aAO, 1.0, uSchem);\nvSide = aSide;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSchem;\nuniform float uRim;\nuniform float uInk;\nuniform float uCap;\nvarying float vAO;\nvarying float vSide;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n#ifdef SIDE_CUT\nif (abs(vSide) < uSchem * 0.999) discard;\n#endif')
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 baseC = diffuseColor.rgb;\ndiffuseColor.rgb *= vAO;')
      .replace('#include <opaque_fragment>', `
        float ndv = abs(dot(normal, normalize(vViewPosition)));
        outgoingLight += uRim * pow(1.0 - ndv, 3.0) * vec3(1.0, 0.96, 0.9) * baseC * (1.0 - uSchem);
        outgoingLight = mix(outgoingLight, baseC, uSchem);
        float edge = smoothstep(0.42, 0.14, ndv) * uSchem * uInk;
        outgoingLight = mix(outgoingLight, baseC * 0.32 + vec3(0.004, 0.006, 0.005), edge * 0.8);
        if (!gl_FrontFacing) outgoingLight = baseC * mix(uCap, 1.0, uSchem);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'membrane-illus' + (sideCut ? '-side' : '');
  return m;
}
