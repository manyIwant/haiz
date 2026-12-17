// A · 叶脉 — the pagoda tier: how Terminalia actually branches.
// A limb grows out level, then splits into a whorl of shoots; leaves crowd in rosettes at the shoot tips.
// As a data object one tier is one school day: each leaf a period. Done periods are mature leaves with
// lit veins, the current one is a bronze flush still unfolding, the rest are buds.
import * as THREE from "three";
import { canvas, tex, rng, fbm3, heightToNormal } from "./kit.js";
import { leafGeometry, leafMaterial, petioleGeometry } from "./leaf.js";

/** tube with a radius that follows f(t) */
export function taperedTube(curve, radius, tubular = 48, radial = 10) {
  const frames = curve.computeFrenetFrames(tubular, false), pos = [], nor = [], uv = [], idx = [];
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular; curve.getPointAt(t, P); const r = radius(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      N.set(0, 0, 0).addScaledVector(frames.normals[i], c).addScaledVector(frames.binormals[i], s).normalize();
      pos.push(P.x + N.x * r, P.y + N.y * r, P.z + N.z * r); nor.push(N.x, N.y, N.z); uv.push(j / radial * 2, t * curve.getLength() * 3);
    }
  }
  for (let i = 0; i < tubular; i++) for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j, b = a + radial + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
let BARK = null;
export function barkMaterial() {
  if (BARK) return BARK;
  const W = 256, H = 512, h = new Float32Array(W * H), c = canvas(W, H), g = c.getContext("2d"), img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // long vertical fissures: noise stretched along the grain
    const n = fbm3(x / 9, y / 70, 1.7, 5), f = Math.abs(fbm3(x / 22, y / 160, 4.2, 3));
    const v = Math.max(0, Math.min(1, 0.55 + n * 0.6 - Math.pow(1 - Math.min(1, f * 5), 6) * 0.7));
    h[y * W + x] = v;
    const i = (y * W + x) * 4, k = 0.6 + v * 0.55;
    img.data[i] = 78 * k; img.data[i + 1] = 66 * k; img.data[i + 2] = 56 * k; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  BARK = new THREE.MeshStandardMaterial({ map: tex(c, { repeat: true }), normalMap: tex(heightToNormal(h, W, H, 4), { srgb: false, repeat: true }), roughness: 0.92 });
  return BARK;
}

export function buildTier({ periods = 8, seed = 4 } = {}) {
  const r = rng(seed), grp = new THREE.Group(), bark = barkMaterial();
  const limb = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.1, -0.06, 0), new THREE.Vector3(0.35, 0.02, 0.02), new THREE.Vector3(0.8, 0.07, -0.02), new THREE.Vector3(1.1, 0.1, 0)]);
  grp.add(new THREE.Mesh(taperedTube(limb, (t) => 0.038 * (1 - t * 0.5)), bark));
  { // saw-cut end: pale heartwood disc so the open tube never shows
    const cap = new THREE.Mesh(new THREE.CircleGeometry(0.038, 20), new THREE.MeshStandardMaterial({ color: "#b59a74", roughness: 0.9 }));
    const p0 = limb.getPointAt(0), tn = limb.getTangentAt(0).negate();
    cap.position.copy(p0); cap.lookAt(p0.clone().add(tn)); grp.add(cap);
  }
  const end = limb.getPointAt(1), shoots = Math.max(3, Math.min(6, Math.round(periods / 2)));
  const leaves = [];
  const geoMature = leafGeometry({ segU: 16, segV: 32, cup: 0.14, seed }), geoBud = leafGeometry({ segU: 10, segV: 20, cup: 0.55, seed: seed + 1 });
  const pet = petioleGeometry(0.1), petMat = new THREE.MeshStandardMaterial({ color: "#5b4a2a", roughness: 0.7 });
  let li = 0;
  for (let s = 0; s < shoots; s++) {
    const a = -0.9 + (s / (shoots - 1)) * 1.8 + (r() - 0.5) * 0.15, L = 0.32 + r() * 0.16;
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const tip = end.clone().addScaledVector(dir, L).add(new THREE.Vector3(0, 0.05 + r() * 0.04, 0));
    const mid = end.clone().addScaledVector(dir, L * 0.5).add(new THREE.Vector3(0, 0.0, 0));
    const shoot = new THREE.CatmullRomCurve3([end.clone(), mid, tip]);
    grp.add(new THREE.Mesh(taperedTube(shoot, (t) => 0.017 * (1 - t * 0.55), 20, 8), bark));
    // leaves at the tip, spiralling, pointing outward and slightly up
    const per = Math.ceil((periods - li) / (shoots - s));
    for (let k = 0; k < per && li < periods; k++, li++) {
      const holder = new THREE.Group(); holder.position.copy(tip);
      const spin = a + ((k + 0.5) / per - 0.5) * 2.6 + (r() - 0.5) * 0.2; // fan outward around the tip
      holder.rotation.order = "YXZ"; holder.rotation.y = -spin - Math.PI / 2; holder.rotation.x = -1.42 + r() * 0.12;
      const mat = leafMaterial();
      const blade = new THREE.Mesh(geoMature, mat), bud = new THREE.Mesh(geoBud, mat);
      const p = new THREE.Mesh(pet, petMat);
      [blade, bud, p].forEach((m) => holder.add(m)); blade.position.y = bud.position.y = 0.09; p.position.y = 0.09;
      grp.add(holder);
      leaves.push({ holder, blade, bud, mat, s: 0.42 + r() * 0.08 });
    }
  }
  return { grp, leaves };
}

export function setTier(T, { done, current, unfold = 1, season = 0 }) {
  T.leaves.forEach((L, i) => {
    let age, fill, open;
    if (i < done) { age = 0.3 + season * 0.5; fill = 1; open = 1; }
    else if (i === current) { age = 0.06 + unfold * 0.14; fill = 0; open = unfold; }
    else { age = 0.02; fill = 0; open = 0; }
    L.mat.userData.u.uAge.value = age; L.mat.userData.u.uFill.value = fill;
    L.blade.visible = open > 0.02; L.bud.visible = open < 0.98;
    const sb = L.s * (0.35 + 0.65 * open); L.blade.scale.setScalar(sb);
    L.bud.scale.setScalar(L.s * 0.11 * (1 - open * 0.5));
  });
}

export default {
  id: "branch", dir: "A", name: "层枝", en: "Pagoda tier",
  note: "榄仁的枝条一层层水平伸出，末端分成一轮小枝，叶子簇生在梢头。作为数据对象，一层枝就是一天：上完的课是成熟叶并点亮叶脉，正在上的是古铜色的新叶正在展开，之后的是芽。",
  params: [
    { key: "periods", label: "节数", min: 4, max: 10, step: 1, value: 8 },
    { key: "done", label: "已上完", min: 0, max: 10, step: 1, value: 3 },
    { key: "unfold", label: "当前展开", min: 0, max: 1, step: 0.01, value: 0.55 },
    { key: "season", label: "季节", min: 0, max: 1, step: 0.01, value: 0 },
  ],
  frame: { target: [1.05, 0.32, 0], dist: 4.2 },
  build() {
    const holder = new THREE.Group(); let T = null, n = 0;
    const update = (p) => {
      if (p.periods !== n) { if (T) holder.remove(T.grp); n = p.periods; T = buildTier({ periods: n }); holder.add(T.grp); }
      setTier(T, { done: Math.min(p.done, n), current: Math.min(p.done, n), unfold: p.unfold, season: p.season });
    };
    holder.position.y = 0.25;
    return { object: holder, update };
  },
};
