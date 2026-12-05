// B · 石与墨 — a garden rock (太湖石-type limestone) grown from a signed field and polygonised with
// marching cubes. The four classic words drive the field: 瘦 tall and narrow, 皱 ridged skin,
// 漏 holes from top to bottom, 透 holes straight through. In the samples the rock is *history*:
// every revision of a record is one more hole worn through — the rock keeps the record of what changed.
import * as THREE from "three";
import { edgeTable, triTable } from "three/addons/objects/MarchingCubes.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { rng, noise3, fbm3 } from "./kit.js";
import { stoneMaterial } from "./stone.js";

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const ellipsoid = (x, y, z, cx, cy, cz, rx, ry, rz) => { const qx = (x - cx) / rx, qy = (y - cy) / ry, qz = (z - cz) / rz; const k0 = Math.hypot(qx, qy, qz), k1 = Math.hypot(qx / rx, qy / ry, qz / rz); return k1 > 1e-6 ? k0 * (k0 - 1) / k1 : -Math.min(rx, ry, rz); };
function capsule(x, y, z, a, b, r) { const pax = x - a[0], pay = y - a[1], paz = z - a[2], bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2]; const h = Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz))); return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r; }

/** the rock as a field; holes = how many revisions it has been through */
export function rockField({ seed = 7, holes = 4, ridge = 1 } = {}) {
  const r = rng(seed), lobes = [], tunnels = [];
  // 瘦: a leaning column of lobes, narrow waist, top heavier than the foot
  let cx = 0, cz = 0;
  for (let i = 0; i < 6; i++) { const y = 0.12 + i * 0.2; cx += (r() - 0.5) * 0.24 + 0.03; cz += (r() - 0.5) * 0.12; const w = 0.2 + 0.07 * Math.sin(i * 1.3 + 1) + r() * 0.05; lobes.push([cx, y, cz, w * (1 + r() * 0.4), 0.17 + r() * 0.05, w * 0.72]); }
  // 透 / 漏: tunnels, sideways and downward; the first ones are wider
  for (let i = 0; i < 9; i++) {
    const L = lobes[1 + Math.floor(r() * 5)], y = L[1] + (r() - 0.5) * 0.12, side = i % 3 !== 2, a = (i * 2.39996) % Math.PI; // golden-angle spread
    const sg = r() < 0.5 ? -1 : 1, ox = L[0] + sg * L[3] * (0.35 + r() * 0.2), oz = L[2] + (r() - 0.5) * L[5] * 0.4;
    const A = side ? [ox + Math.cos(a) * 0.6, y + 0.08, oz + Math.sin(a) * 0.6] : [ox, y + 0.32, oz];
    const B = side ? [ox - Math.cos(a) * 0.6, y - 0.08, oz - Math.sin(a) * 0.6] : [ox + (r() - 0.5) * 0.1, y - 0.3, oz];
    tunnels.push({ A, B, rad: Math.min(L[3] * 0.4, 0.06 + r() * 0.045) * (side ? 1 : 0.7) });
  }
  const pockets = [];
  for (let i = 0; i < 44; i++) { const L = lobes[Math.floor(r() * 6)], a = r() * Math.PI * 2; pockets.push([L[0] + Math.cos(a) * L[3] * 0.95, L[1] + (r() - 0.5) * L[4] * 1.4, L[2] + Math.sin(a) * L[5] * 0.95, 0.022 + r() * r() * 0.05]); }
  const n = Math.min(holes, tunnels.length), frac = holes - Math.floor(holes);
  return (x, y, z) => {
    let d = 1e9;
    for (const L of lobes) d = smin(d, ellipsoid(x, y, z, L[0], L[1], L[2], L[3], L[4], L[5]), 0.16);
    d = smax(d, -y + 0.005, 0.02); // flat foot where it stands
    // 皱: ridged noise eats into the surface (sharp ridges, soft hollows)
    const rn = 1 - Math.abs(noise3(x * 6.5, y * 4.5, z * 6.5)), rn2 = 1 - Math.abs(noise3(x * 15 + 3, y * 11, z * 15));
    d += ridge * (0.06 * (1 - rn * rn) + 0.016 * (1 - rn2 * rn2)) - 0.025 * ridge;
    for (const q of pockets) d = smax(d, -(Math.hypot(x - q[0], y - q[1], z - q[2]) - q[3] * ridge), 0.03);
    for (let i = 0; i < Math.ceil(n); i++) {
      const T = tunnels[i], grow = i < Math.floor(n) ? 1 : frac;
      if (grow <= 0) continue;
      const wob = 0.025 * noise3(x * 9 + i, y * 9, z * 9);
      d = smax(d, -(capsule(x, y, z, T.A, T.B, T.rad * grow) + wob), 0.05);
    }
    // the spine is never cut: whatever wears through, the rock still stands in one piece
    for (let i = 0; i < 5; i++) { const a = lobes[i], b = lobes[i + 1]; d = smin(d, capsule(x, y, z, [a[0], a[1], a[2]], [b[0], b[1], b[2]], 0.075) + 0.012 * noise3(x * 11, y * 11, z * 11), 0.07); }
    return d;
  };
}

/** marching cubes over [-0.6,0.6]×[0,1.4]×[-0.45,0.45] */
export function polygonise(f, res = 56) {
  const min = [-0.6, -0.02, -0.45], max = [0.6, 1.42, 0.45], nx = res, ny = Math.round(res * 1.2), nz = Math.round(res * 0.75);
  const sx = (max[0] - min[0]) / nx, sy = (max[1] - min[1]) / ny, sz = (max[2] - min[2]) / nz;
  const F = new Float32Array((nx + 1) * (ny + 1) * (nz + 1)), id = (i, j, k) => (k * (ny + 1) + j) * (nx + 1) + i;
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const edge = i === 0 || j === 0 || k === 0 || i === nx || j === ny || k === nz;
    F[id(i, j, k)] = edge ? 1 : f(min[0] + i * sx, min[1] + j * sy, min[2] + k * sz);
  }
  const C = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  const out = [], v = new Float32Array(8), vl = new Float32Array(36);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let ci = 0;
    for (let c = 0; c < 8; c++) { v[c] = F[id(i + C[c][0], j + C[c][1], k + C[c][2])]; if (v[c] < 0) ci |= 1 << c; }
    const em = edgeTable[ci]; if (!em) continue;
    for (let e = 0; e < 12; e++) if (em & (1 << e)) {
      const [a, b] = E[e], t = v[a] / (v[a] - v[b]);
      vl[e * 3] = min[0] + (i + C[a][0] + (C[b][0] - C[a][0]) * t) * sx;
      vl[e * 3 + 1] = min[1] + (j + C[a][1] + (C[b][1] - C[a][1]) * t) * sy;
      vl[e * 3 + 2] = min[2] + (k + C[a][2] + (C[b][2] - C[a][2]) * t) * sz;
    }
    for (let t = ci * 16; triTable[t] !== -1; t += 3) for (const q of [0, 2, 1]) { const e = triTable[t + q]; out.push(vl[e * 3], vl[e * 3 + 1], vl[e * 3 + 2]); }
  }
  let g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g = mergeVertices(g, 1e-5); g.computeVertexNormals();
  // colour: pale limestone, darker in hollows and where rain runs down (vertical streaks)
  const p = g.attributes.position, nrm = g.attributes.normal, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), up = nrm.getY(i);
    const cav = Math.max(0, -f(x + nrm.getX(i) * 0.03, y + up * 0.03, z + nrm.getZ(i) * 0.03) / 0.03 + 1) * 0.5; // <1 inside hollows
    const streak = 0.5 + 0.5 * fbm3(x * 14, y * 1.6, z * 14, 3), moss = Math.max(0, up) * Math.max(0, fbm3(x * 5, y * 5, z * 5, 3) - 0.1) * 2;
    let L = 0.1 + 0.06 * streak - 0.07 * Math.min(1, cav) + 0.03 * Math.max(0, up);
    col[i * 3] = L * 0.94 * (1 - moss * 0.45); col[i * 3 + 1] = L * 0.98 * (1.0 + moss * 0.05); col[i * 3 + 2] = L * (1.04 - moss * 0.45);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

export function rockMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
  m.onBeforeCompile = (sh) => { // fine pitting so close views are not plastic
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = position;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vW;
float h3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vn(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace("#include <color_fragment>", "#include <color_fragment>\n float pit = vn(vW*90.)*.6 + vn(vW*28.)*.4; diffuseColor.rgb *= .78 + .38*pit;");
  };
  return m;
}

export default {
  id: "taihu", dir: "B", name: "石", en: "Garden rock",
  note: "按「瘦、皱、漏、透」生成的园石：签名距离场 + 自写的 marching cubes。数据上，它记录「历史变更」：一条记录每被改一次，石上就多穿一个孔。孔不会消失，所以改过多少次，一眼就看得出。",
  params: [
    { key: "holes", label: "改动次数", min: 0, max: 9, step: 0.05, value: 3 },
    { key: "ridge", label: "皱", min: 0, max: 1.6, step: 0.05, value: 1 },
    { key: "seed", label: "石种", min: 1, max: 30, step: 1, value: 7 },
    { key: "res", label: "精度", options: ["预览 40", "标准 56", "精细 80"], value: "标准 56" },
  ],
  frame: { target: [0, 0.62, 0], dist: 3.4 },
  build() {
    const grp = new THREE.Group(), mat = rockMaterial(), mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.06, 64), stoneMaterial("basalt", 2)); base.position.y = 0.03; base.receiveShadow = true;
    mesh.position.y = 0.055; grp.add(base, mesh);
    let key = "", timer = 0;
    const rebuild = (p) => { const res = parseInt(String(p.res).replace(/\D+/g, "")) || 56; const g = polygonise(rockField({ seed: p.seed, holes: p.holes, ridge: p.ridge }), res); mesh.geometry.dispose(); mesh.geometry = g; };
    return {
      object: grp,
      update: (p) => { const k = JSON.stringify(p); if (k === key) return; const first = !key; key = k; clearTimeout(timer); if (first) rebuild(p); else timer = setTimeout(() => rebuild(p), 120); },
    };
  },
};
