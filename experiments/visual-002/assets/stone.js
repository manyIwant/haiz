// B · 石与墨 — the two paving stones of the campus itself.
// campus.json (海南中学官网《校园景观简介》): "校园园建采用芝麻白、海南黑（火烧面）石料铺砌路面".
// 海南黑 is Hainan volcanic basalt — vesicular, flame-finished. 芝麻白 is a sesame-speckled granite.
// Materials are generated (albedo, roughness, normal); states: dry, wet after rain, worn by feet.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { canvas, tex, rng, fbm3, worley, heightToNormal, greyCanvas } from "./kit.js";

const cache = {};
export function stoneMaps(kind = "basalt", S = 512) {
  if (cache[kind]) return cache[kind];
  const h = new Float32Array(S * S), alb = canvas(S), g = alb.getContext("2d"), img = g.createImageData(S, S), rough = new Float32Array(S * S);
  const r = rng(kind === "basalt" ? 5 : 9);
  if (kind === "basalt") {
    const W = worley(S, S, 260, 21), W2 = worley(S, S, 1400, 22);
    for (let i = 0; i < S * S; i++) {
      const x = i % S, y = (i / S) | 0;
      const grain = fbm3(x / 3, y / 3, 1, 2) * 0.5 + fbm3(x / 40, y / 40, 4, 3);
      // vesicles: big ones sparse, small ones many
      const big = W.F1[i] < 3.2 + W.ID[i] * 4.5 && W.ID[i] > 0.55 ? 1 : 0, small = W2.F1[i] < 1.3 + W2.ID[i] * 1.2 && W2.ID[i] > 0.35 ? 1 : 0;
      const pore = Math.max(big, small);
      h[i] = 0.6 + grain * 0.18 - pore * 0.55;
      const v = (0.15 + grain * 0.06) * (1 - pore * 0.55), j = i * 4;
      // flame finish leaves tiny bright crystal flecks
      const fleck = r() > 0.995 ? 0.12 : 0;
      img.data[j] = (v + fleck) * 255; img.data[j + 1] = (v * 1.0 + fleck) * 255; img.data[j + 2] = (v * 1.04 + fleck) * 255; img.data[j + 3] = 255;
      rough[i] = 0.82 + pore * 0.15;
    }
  } else {
    const W = worley(S, S, 2600, 31);
    for (let i = 0; i < S * S; i++) {
      const x = i % S, y = (i / S) | 0;
      const cloud = fbm3(x / 60, y / 60, 7, 4), fine = fbm3(x / 2.5, y / 2.5, 3, 2);
      const bio = W.F1[i] < 1.0 + W.ID[i] * 1.4 && W.ID[i] > 0.78; // black biotite specks
      const qtz = W.ID[i] < 0.12;                                   // greyer quartz grains
      let v = 0.78 + cloud * 0.06 + fine * 0.05;
      if (qtz) v -= 0.12; if (bio) v = 0.12 + fine * 0.08;
      h[i] = 0.5 + fine * 0.2 + (bio ? -0.1 : 0);
      const j = i * 4; img.data[j] = v * 255; img.data[j + 1] = v * 0.985 * 255; img.data[j + 2] = v * 0.96 * 255; img.data[j + 3] = 255;
      rough[i] = 0.7 + fine * 0.1;
    }
  }
  g.putImageData(img, 0, 0);
  cache[kind] = { map: tex(alb, { repeat: true }), normal: tex(heightToNormal(h, S, S, kind === "basalt" ? 5 : 2), { srgb: false, repeat: true }), rough: tex(greyCanvas(rough, S, S), { srgb: false, repeat: true }) };
  return cache[kind];
}
/** a stone material with wet/wear uniforms */
export function stoneMaterial(kind = "basalt", repeat = 1) {
  const M = stoneMaps(kind);
  const m = new THREE.MeshStandardMaterial({ map: M.map, normalMap: M.normal, roughnessMap: M.rough, roughness: 1, normalScale: new THREE.Vector2(1, 1) });
  const u = { uWet: { value: 0 }, uWear: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uWet; uniform float uWear;")
      .replace("#include <map_fragment>", "#include <map_fragment>\n diffuseColor.rgb *= mix(1., .55, uWet); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.25+.02, uWear*.6);")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .12, uWet); roughnessFactor = mix(roughnessFactor, roughnessFactor*.7, uWear);");
  };
  m.userData.u = u;
  [M.map, M.normal, M.rough].forEach((t) => t.repeat.set(repeat, repeat));
  return m;
}

export default {
  id: "paving", dir: "B", name: "海南黑 · 芝麻白", en: "Campus paving stones",
  note: "校园路面真实使用的两种石材（据 campus.json 引官网《校园景观简介》）：海南黑是火烧面的火山玄武岩，布满气孔；芝麻白是带黑色斑点的花岗岩。材质全部程序生成，有干、雨后湿、被走旧三种状态。",
  params: [
    { key: "wet", label: "雨后", min: 0, max: 1, step: 0.01, value: 0 },
    { key: "wear", label: "走旧", min: 0, max: 1, step: 0.01, value: 0.2 },
    { key: "layout", label: "铺法", options: ["错缝混铺", "对缝", "单块"], value: 0 },
  ],
  frame: { target: [0, 0.02, 0], dist: 2.2 },
  build() {
    const grp = new THREE.Group(), blk = stoneMaterial("basalt"), wht = stoneMaterial("sesame");
    const geo = new RoundedBoxGeometry(0.6, 0.05, 0.3, 3, 0.006);
    let layout = -1;
    const lay = (L) => {
      grp.clear();
      const put = (x, z, rot, mat) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, 0.025, z); m.rotation.y = rot; m.castShadow = m.receiveShadow = true; grp.add(m); };
      if (L === 2) { put(-0.33, 0, 0, blk); put(0.33, 0, 0, wht); return; }
      const gap = 0.006;
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
        const mat = (L === 0 ? (i + j) % 2 : j % 2) ? blk : wht;
        if (L === 0) put(i * (0.6 + gap) + ((j & 1) ? 0.3 : 0), j * (0.3 + gap), 0, Math.abs((i * 7 + j * 13) % 5) < 2 ? blk : wht);
        else put(i * (0.6 + gap), j * (0.3 + gap), 0, mat);
      }
    };
    return { object: grp, update: (p) => { if (p.layout !== layout) { layout = p.layout; lay(layout); } for (const m of [blk, wht]) { m.userData.u.uWet.value = p.wet; m.userData.u.uWear.value = p.wear; } } };
  },
};
