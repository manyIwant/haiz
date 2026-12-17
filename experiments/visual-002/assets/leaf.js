// A · 叶脉 — the Terminalia catappa leaf, generated.
// Shape: obovate (widest about 70% up), cuneate base narrowing into a short stout petiole, blunt apex.
// Venation: midrib + 8–10 pairs of secondaries that arch and loop near the margin (brochidodromous),
// a reticulate tertiary net between them. Age drives colour the way this species really turns:
// young flush bronze-red → mature deep green → yellow → red → dry brown and curled.
// "fill" lights secondaries in order — the leaf as a data object (e.g. periods of a day).
import * as THREE from "three";
import { canvas, tex, rng, fbm3, worley, heightToNormal, clamp01 } from "./kit.js";

export const LEAF = { length: 1, width: 0.56 };
export const halfWidth = (t) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, t)), 1.85))), 0.72);

const PAIRS = 9;
export const secondaryStarts = Array.from({ length: PAIRS }, (_, i) => 0.1 + (i / (PAIRS - 1)) * 0.74);

/** vein maps in leaf UV space (u: 0..1 across, v: 0..1 base→apex). r = vein strength, g = secondary index/PAIRS, b = blotch noise */
let VEIN = null;
export function veinMaps(size = 1024) {
  if (VEIN) return VEIN;
  const S = size, c = canvas(S), g = c.getContext("2d");
  g.fillStyle = "#000"; g.fillRect(0, 0, S, S);
  const X = (u) => u * S, Y = (v) => (1 - v) * S; // v up
  const edge = (v) => 0.5 * halfWidth(v);           // half-width in uv
  const id = canvas(S), gi = id.getContext("2d"); gi.fillStyle = "#000"; gi.fillRect(0, 0, S, S);
  // tertiary net: Worley cell borders, faint, clipped to the blade
  const W = 256, wor = worley(W, W, 1300, 7);
  const net = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = 1 - y / S, e = edge(v);
    if (Math.abs(u - 0.5) > e) continue;
    const i = ((y * W / S) | 0) * W + ((x * W / S) | 0), d = wor.F2[i] - wor.F1[i];
    const k = Math.max(0, 1 - d / 1.1) * 46;
    const j = (y * S + x) * 4; net.data[j] = k; net.data[j + 3] = 255;
  }
  g.putImageData(net, 0, 0);
  g.globalCompositeOperation = "lighter"; g.lineCap = "round";
  // secondaries: arch from the midrib toward the margin, then loop up to the next one
  secondaryStarts.forEach((t0, k) => {
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const a = i / 40, v = t0 + 0.05 * a + (0.2 - t0 * 0.1) * Math.pow(a, 2.3), e = edge(Math.min(1, v));
        const reach = 0.9 - 0.08 * a;
        pts.push([0.5 + s * e * reach * Math.pow(a, 0.55), v]);
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const w = (1 - i / pts.length) * 7.5 + 1.6;
        g.strokeStyle = `rgb(${210 - i * 2},0,0)`; g.lineWidth = w;
        g.beginPath(); g.moveTo(X(pts[i][0]), Y(pts[i][1])); g.lineTo(X(pts[i + 1][0]), Y(pts[i + 1][1])); g.stroke();
        gi.strokeStyle = `rgb(0,${Math.round(((k + 1) / PAIRS) * 255)},0)`; gi.lineWidth = w + 9;
        gi.beginPath(); gi.moveTo(X(pts[i][0]), Y(pts[i][1])); gi.lineTo(X(pts[i + 1][0]), Y(pts[i + 1][1])); gi.stroke();
      }
    }
  });
  // midrib, tapering
  for (let i = 0; i < 60; i++) {
    const a = i / 60, b = (i + 1) / 60;
    g.strokeStyle = "rgb(255,0,0)"; g.lineWidth = 22 * (1 - a) + 3;
    g.beginPath(); g.moveTo(X(0.5), Y(a * 0.97)); g.lineTo(X(0.5), Y(b * 0.97)); g.stroke();
  }
  g.globalCompositeOperation = "source-over";
  // blotch noise in blue, secondary index in green
  const img = g.getImageData(0, 0, S, S), ids = gi.getImageData(0, 0, S, S).data;
  const height = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const j = (y * S + x) * 4;
    img.data[j + 1] = ids[j + 1];
    img.data[j + 2] = clamp01(0.5 + fbm3(x / 90, y / 90, 3.1, 4) * 1.1) * 255;
    height[y * S + x] = img.data[j] / 255;
  }
  g.putImageData(img, 0, 0);
  // normal from veins (sunken veins on top surface → negative height)
  const small = 512, h2 = new Float32Array(small * small);
  for (let y = 0; y < small; y++) for (let x = 0; x < small; x++) h2[y * small + x] = -height[(y * 2) * S + x * 2] * 0.6 + fbm3(x / 20, y / 20, 9, 3) * 0.08;
  VEIN = { map: tex(c, { srgb: false }), normal: tex(heightToNormal(h2, small, small, 3, false), { srgb: false }) };
  return VEIN;
}

/** blade + petiole geometry, UVs in leaf space */
export function leafGeometry({ segU = 28, segV = 56, cup = 0.16, arch = 0.08, twist = 0.0, curl = 0, seed = 1 } = {}) {
  const pos = [], uv = [], idx = [];
  const r = rng(seed), wob = r() * 10;
  for (let j = 0; j <= segV; j++) {
    const t = j / segV;
    const hw = halfWidth(t) * LEAF.width * 0.5;
    for (let i = 0; i <= segU; i++) {
      const u = i / segU, s = u * 2 - 1;
      let x = s * hw;
      // margin is very slightly undulate
      x *= 1 + 0.025 * Math.sin(t * 38 + wob) * Math.abs(s);
      let y = t * LEAF.length;
      let z = cup * s * s * hw * 2 + arch * Math.sin(Math.PI * t) - 0.012 * Math.exp(-Math.pow(s * 9, 2)) * (1 - t);
      // dry curl: margins roll under, tip rolls back
      z -= curl * (0.35 * Math.pow(Math.abs(s), 2.4) * hw * 3 + 0.25 * Math.pow(t, 3));
      x *= 1 - curl * 0.18 * Math.abs(s);
      const a = twist * (t - 0.3);
      pos.push(x * Math.cos(a) - z * Math.sin(a), y, x * Math.sin(a) + z * Math.cos(a));
      uv.push(0.5 + s * halfWidth(t) * 0.5, t);
    }
  }
  const row = segU + 1;
  for (let j = 0; j < segV; j++) for (let i = 0; i < segU; i++) { const a = j * row + i; idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
export function petioleGeometry(len = 0.16) {
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.01, 0), new THREE.Vector3(0, -len * 0.5, -0.01), new THREE.Vector3(0.004, -len, -0.03)]);
  const g = new THREE.TubeGeometry(curve, 12, 0.0055, 8, false);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + (-v.y / len) * 0.5; v.x *= k; v.z *= k; p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
}

/** a material whose colour follows age; uniforms exposed for animation */
export function leafMaterial() {
  const V = veinMaps();
  const u = { uAge: { value: 0.3 }, uFill: { value: 0 }, uFillCol: { value: new THREE.Color("#f3dc8a") }, tVein: { value: V.map } };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0, side: THREE.DoubleSide, normalMap: V.normal, normalScale: new THREE.Vector2(0.8, 0.8) });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vLeafUv;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvLeafUv = uv;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
uniform float uAge; uniform float uFill; uniform vec3 uFillCol; uniform sampler2D tVein; varying vec2 vLeafUv;
vec3 ageCol(float a, float blot){
  vec3 bronze=vec3(.30,.03,.018), young=vec3(.16,.20,.02), green=vec3(.018,.065,.012), yel=vec3(.62,.34,.012), red=vec3(.42,.025,.008), brown=vec3(.10,.045,.015);
  vec3 c = mix(bronze, young, smoothstep(0.,.14,a));
  c = mix(c, green, smoothstep(.12,.26,a));
  c = mix(c, yel, smoothstep(.42+blot*.12,.6+blot*.1,a));
  c = mix(c, red, smoothstep(.58+blot*.1,.76,a));
  c = mix(c, brown, smoothstep(.84,.98,a));
  return c;
}`).replace("#include <map_fragment>", `
  vec4 vn = texture2D(tVein, vLeafUv);
  float vein = vn.r, sec = vn.g, blot = vn.b;
  vec3 base = ageCol(uAge, blot - .5);
  // veins read paler in green leaves, yellow-green in red leaves
  vec3 veinCol = mix(base*2.4+vec3(.02,.035,.0), vec3(.70,.50,.10), smoothstep(.45,.7,uAge));
  vec3 col = mix(base, veinCol, clamp(vein*1.25,0.,1.));
  // margins dry first when old
  col = mix(col, vec3(.07,.035,.012), smoothstep(.7,1.,uAge)*(1.-smoothstep(.0,.06,.5*halfW(vLeafUv.y)-abs(vLeafUv.x-.5))));
  // filled secondaries (data): the vein and a band of lamina around it turn pale gold
  float lit = step(.001, sec) * step(sec, uFill + .001);
  col = mix(col, uFillCol, lit*.8*smoothstep(.25,.85,vein));
  if(!gl_FrontFacing) col = mix(col, col*1.6 + vec3(.01,.015,.004), .7);
  diffuseColor.rgb = col;
`).replace("#include <common>", `#include <common>
float halfW(float t){ return pow(max(0., sin(3.14159*pow(clamp(t,0.,1.),1.85))), .72); }`);
  };
  m.userData.u = u;
  return m;
}

/** the lab asset */
export default {
  id: "leaf", dir: "A", name: "榄仁叶", en: "Terminalia leaf",
  note: "倒卵形、楔形叶基、粗短叶柄；侧脉 9 对在叶缘前弯拱相连。年龄驱动颜色：嫩叶古铜红 → 深绿 → 黄 → 红 → 枯褐卷曲。「点亮」按顺序填充侧脉，叶子本身就是一个数据对象。",
  params: [
    { key: "age", label: "年龄", min: 0, max: 1, step: 0.01, value: 0.3 },
    { key: "fill", label: "点亮侧脉", min: 0, max: 1, step: 0.01, value: 0 },
    { key: "seed", label: "个体", min: 1, max: 9, step: 1, value: 1 },
  ],
  frame: { target: [0, 0.42, 0], dist: 2.6 },
  build() {
    const grp = new THREE.Group();
    const mat = leafMaterial();
    const pet = new THREE.Mesh(petioleGeometry(), new THREE.MeshStandardMaterial({ color: "#5b4a2a", roughness: 0.7 }));
    let blade = null, key = "";
    const update = (p) => {
      const curl = Math.max(0, (p.age - 0.82) / 0.18);
      const k = `${p.seed}|${curl.toFixed(2)}`;
      if (k !== key) { key = k; if (blade) { grp.remove(blade); blade.geometry.dispose(); } blade = new THREE.Mesh(leafGeometry({ seed: p.seed, curl, cup: 0.12 + p.seed * 0.01, twist: (p.seed % 3 - 1) * 0.08 }), mat); blade.castShadow = true; grp.add(blade); }
      mat.userData.u.uAge.value = p.age; mat.userData.u.uFill.value = p.fill;
      pet.material.color.set(p.age < 0.15 ? "#7a3524" : p.age > 0.6 ? "#7a3a1c" : "#5b5a2a");
    };
    pet.castShadow = true; grp.add(pet);
    grp.rotation.set(-0.35, Math.PI, 0);
    return { object: grp, update };
  },
};
