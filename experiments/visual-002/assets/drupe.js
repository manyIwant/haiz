// A · 叶脉 — the fruit: a laterally flattened drupe with a keel around its edge, ripening
// green → yellow → red → purple-black. In the samples it stands for a candidate item that must
// ripen (be confirmed) before it becomes real; a rejected one falls and bruises.
import * as THREE from "three";
import { canvas, tex, rng, fbm3 } from "./kit.js";

export function drupeGeometry() {
  const g = new THREE.SphereGeometry(1, 96, 64), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let { x, y, z } = v;
    y *= 1.5; z *= 0.5;
    // keel: the rim between the two flat faces swells into a ridge
    const rr = Math.hypot(x, y), keel = 0.2 * Math.exp(-Math.pow(z / 0.07, 2));
    if (rr > 1e-4) { x += (x / rr) * keel; y += (y / rr) * keel * 0.8; }
    // apex slightly beaked, base rounder
    if (y > 0) { const k = 1 - 0.32 * Math.pow(y / 1.7, 1.6); x *= k; z *= k; }
    y += 0.06 * Math.pow(Math.max(0, y) / 1.5, 4);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}
let SKIN = null;
function skinTex() {
  if (SKIN) return SKIN;
  const S = 512, c = canvas(S), g = c.getContext("2d"), img = g.createImageData(S, S), r = rng(11);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const n = fbm3(x / 40, y / 40, 2, 4), i = (y * S + x) * 4; const v = 200 + n * 60; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  // lenticels
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,250,230,${0.25 + r() * 0.35})`; g.beginPath(); g.ellipse(r() * S, r() * S, 0.6 + r() * 1.3, 0.5 + r(), r() * 3, 0, 7); g.fill(); }
  SKIN = tex(c, { srgb: false, repeat: true });
  return SKIN;
}
export function drupeMaterial() {
  const u = { uRipe: { value: 0 }, uBruise: { value: 0 }, tSkin: { value: skinTex() } };
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP = position;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
uniform float uRipe; uniform float uBruise; uniform sampler2D tSkin; varying vec3 vP;`).replace("#include <map_fragment>", `
  float n = texture2D(tSkin, vec2(atan(vP.x, vP.z)/6.283+.5, vP.y*.35+.5)).r;
  // ripening starts on the sun side (+x) and at the shoulders
  float side = smoothstep(-1.2, 1.2, vP.x + vP.y*.4);
  float r = clamp(uRipe*1.25 - (1.-side)*.25, 0., 1.);
  vec3 green=vec3(.025,.075,.01), yel=vec3(.40,.25,.012), red=vec3(.22,.018,.008), plum=vec3(.035,.006,.012);
  vec3 c = mix(green, yel, smoothstep(.0,.4,r)); c = mix(c, red, smoothstep(.35,.75,r)); c = mix(c, plum, smoothstep(.75,1.,r));
  c *= .55 + .7*n;
  c = mix(c, vec3(.08,.05,.02), uBruise*smoothstep(.3,.9, fract(sin(dot(floor(vP*5.),vec3(12.9,78.2,37.7)))*43758.5)) );
  diffuseColor.rgb = c;
`);
  };
  m.userData.u = u;
  return m;
}
export default {
  id: "drupe", dir: "A", name: "榄仁果", en: "Drupe",
  note: "侧扁的核果，边缘一圈龙骨状脊，从向阳面开始由绿转黄、红，最后近紫黑。样本里它代表「待确认的事项」：确认就成熟，拒绝就落地、出现瘀痕。",
  params: [
    { key: "ripe", label: "成熟", min: 0, max: 1, step: 0.01, value: 0.15 },
    { key: "bruise", label: "落地", min: 0, max: 1, step: 0.01, value: 0 },
  ],
  frame: { target: [0, 0.3, 0], dist: 2.0 },
  build() {
    const grp = new THREE.Group(), mat = drupeMaterial();
    const fruit = new THREE.Mesh(drupeGeometry(), mat); fruit.scale.setScalar(0.18); fruit.position.y = 0.3; fruit.rotation.z = 0.25;
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.12, 8), new THREE.MeshStandardMaterial({ color: "#4a3b22", roughness: 0.8 }));
    stalk.position.set(-0.06, 0.58, 0); stalk.rotation.z = 0.35;
    grp.add(fruit, stalk);
    return { object: grp, update: (p) => { mat.userData.u.uRipe.value = p.ripe; mat.userData.u.uBruise.value = p.bruise; fruit.rotation.x = p.bruise * 1.3; fruit.position.y = 0.3 - p.bruise * 0.1; stalk.visible = p.bruise < 0.05; } };
  },
};
