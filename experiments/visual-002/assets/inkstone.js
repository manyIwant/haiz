// B · 石与墨 — the inkstone (砚). The campus pond 砚池 is named after it.
// A carved stone slab: a raised rim, a slightly dished grinding hall (砚堂) and a deep ink pool (墨池)
// at the head. Grinding fills the pool; the hall carries a wet film of ink. As a data object it holds
// attention (focus time = ink ground), and its pool is where incoming notices land as drops.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { canvas, tex, fbm3, heightToNormal, smooth, clamp01 } from "./kit.js";

const W = 0.46, D = 0.66, H = 0.075, RIM = 0.03;
function rr(x, z, w, d, r) { const qx = Math.abs(x) - w / 2 + r, qz = Math.abs(z) - d / 2 + r; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r; }
/** depth below the rim at (x,z), and which zone: 0 rim, 1 hall, 2 pool */
export function carve(x, z) {
  const outer = rr(x, z, W, D, 0.05);
  const inner = rr(x, z, W - RIM * 2, D - RIM * 2, 0.035);
  if (inner > 0) return [0, 0];
  // pool: an oval at the head (−z), hall: the rest, joined by a soft lip
  const pz = -D / 2 + RIM + 0.1, pool = Math.hypot(x / 0.15, (z - pz) / 0.075) - 1;
  const lip = smooth(-0.02, 0.012, inner);
  const hall = 0.006 + 0.004 * (1 - Math.min(1, Math.hypot(x / 0.17, (z + 0.06) / 0.24)));
  const poolD = 0.042 * (1 - smooth(-0.4, 0.15, pool));
  let d = Math.max(hall, poolD) * (1 - lip * 0.0) - 0.0;
  d *= 1 - smooth(-0.012, 0, inner);
  return [d, pool < 0.15 ? 2 : 1];
}
let STONE = null;
function stoneTex() {
  if (STONE) return STONE;
  const S = 512, c = canvas(S), g = c.getContext("2d"), img = g.createImageData(S, S), h = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) {
    const x = i % S, y = (i / S) | 0, n = fbm3(x / 70, y / 70, 3, 5), f = fbm3(x / 4, y / 4, 8, 2);
    // a purple-grey mudstone with faint green "veins"
    const vein = Math.exp(-Math.pow(fbm3(x / 60, y / 60, 11, 3) * 9, 2));
    const j = i * 4, base = 0.24 + n * 0.08 + f * 0.03;
    img.data[j] = (base * 1.04) * 255; img.data[j + 1] = (base * 0.92 + vein * 0.05) * 255; img.data[j + 2] = (base * 0.98) * 255; img.data[j + 3] = 255;
    h[i] = n * 0.3 + f * 0.2;
  }
  g.putImageData(img, 0, 0);
  STONE = { map: tex(c, { repeat: true }), normal: tex(heightToNormal(h, S, S, 1.5), { srgb: false, repeat: true }) };
  STONE.map.repeat.set(2.5, 2.5); STONE.normal.repeat.set(2.5, 2.5);
  return STONE;
}
export function inkstoneMaterial() {
  const T = stoneTex();
  const u = { uInk: { value: 0.3 } };
  const m = new THREE.MeshStandardMaterial({ map: T.map, normalMap: T.normal, roughness: 0.62, metalness: 0.0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aZone; attribute float aDepth; varying float vZone; varying float vDepth;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvZone = aZone; vDepth = aDepth;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uInk; varying float vZone; varying float vDepth;")
      .replace("#include <map_fragment>", "#include <map_fragment>\n float film = step(.5, vZone) * smoothstep(.0, .25, uInk) * (vZone > 1.5 ? 1. : .55 + .45*uInk);\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012,.012,.016), film);")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .08, step(.5, vZone) * smoothstep(.05,.3,uInk));");
  };
  m.userData.u = u;
  return m;
}
export function inkstoneGeometry(seg = 160) {
  const g = new THREE.PlaneGeometry(W, D, seg, Math.round(seg * D / W)); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, zone = new Float32Array(p.count), depth = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), out = rr(x, z, W, D, 0.05);
    const [d, zn] = carve(x, z);
    // outside the rounded outline: pull the vertex back onto the outline
    if (out > 0) { const e = 1e-4, gx = (rr(x + e, z, W, D, 0.05) - rr(x - e, z, W, D, 0.05)) / (2 * e), gz = (rr(x, z + e, W, D, 0.05) - rr(x, z - e, W, D, 0.05)) / (2 * e); p.setX(i, x - gx * out); p.setZ(i, z - gz * out); }
    p.setY(i, -d); zone[i] = zn; depth[i] = d;
  }
  g.setAttribute("aZone", new THREE.BufferAttribute(zone, 1)); g.setAttribute("aDepth", new THREE.BufferAttribute(depth, 1));
  g.computeVertexNormals();
  return g;
}
export default {
  id: "inkstone", dir: "B", name: "砚", en: "Inkstone",
  note: "校园里的砚池就以砚得名。程序雕出的砚台：砚边、微凹的砚堂、砚首的墨池。研墨时墨池加满、砚堂留一层湿亮的墨。数据上，它盛放「专注」（磨了多久就有多少墨），墨池也是通知落下的地方。",
  params: [
    { key: "ink", label: "墨", min: 0, max: 1, step: 0.01, value: 0.45 },
    { key: "grind", label: "研磨", min: 0, max: 1, step: 1, value: 0 },
  ],
  frame: { target: [0, 0.06, 0], dist: 1.45 },
  build() {
    const grp = new THREE.Group(), mat = inkstoneMaterial();
    // body: rounded slab; top: carved surface (clipped to the outline by alpha test)
    const sh = new THREE.Shape(), r = 0.05, w = W / 2, d = D / 2;
    sh.moveTo(-w + r, -d); sh.lineTo(w - r, -d); sh.quadraticCurveTo(w, -d, w, -d + r); sh.lineTo(w, d - r); sh.quadraticCurveTo(w, d, w - r, d); sh.lineTo(-w + r, d); sh.quadraticCurveTo(-w, d, -w, d - r); sh.lineTo(-w, -d + r); sh.quadraticCurveTo(-w, -d, -w + r, -d);
    const bodyGeo = new THREE.ExtrudeGeometry(sh, { depth: H - 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3, curveSegments: 24 });
    bodyGeo.rotateX(Math.PI / 2); bodyGeo.translate(0, H - 0.004, 0);
    const zf = new Float32Array(bodyGeo.attributes.position.count); bodyGeo.setAttribute("aZone", new THREE.BufferAttribute(zf, 1)); bodyGeo.setAttribute("aDepth", new THREE.BufferAttribute(zf.slice(), 1));
    const body = new THREE.Mesh(bodyGeo, [new THREE.MeshBasicMaterial({ visible: false }), mat]);
    const top = new THREE.Mesh(inkstoneGeometry(), mat); top.position.y = H + 0.0004; top.scale.set(1.017, 1, 1.012);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshPhysicalMaterial({ color: "#050507", roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.97 }));
    pool.rotation.x = -Math.PI / 2; pool.scale.set(0.148, 0.074, 1);
    const pz = -D / 2 + RIM + 0.1; pool.position.set(0, H - 0.042, pz);
    // ink stick: a black bar with a gilt line
    const stick = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.022, 0.24, 3, 0.006), new THREE.MeshPhysicalMaterial({ color: "#0b0b0d", roughness: 0.45, clearcoat: 0.4, sheen: 0.4, sheenColor: new THREE.Color("#3a3a44") }));
    const gilt = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.0015, 0.16), new THREE.MeshStandardMaterial({ color: "#c7a24a", metalness: 1, roughness: 0.35 }));
    gilt.position.y = 0.0115; stick.add(gilt);
    grp.add(body, top, pool, stick);
    const place = (t, grinding) => {
      if (grinding) { const a = t * 2.2; stick.position.set(Math.cos(a) * 0.06, H + 0.07, 0.08 + Math.sin(a) * 0.08); stick.rotation.set(-1.25, 0, 0.12); }
      else { stick.position.set(W / 2 + 0.07, 0.011, 0.05); stick.rotation.set(0, 0.18, 0); }
    };
    let P = {};
    return {
      object: grp,
      update: (p) => { P = p; mat.userData.u.uInk.value = p.ink; pool.visible = p.ink > 0.03; pool.position.y = H - 0.042 + 0.034 * clamp01(p.ink); pool.scale.set(0.11 + 0.04 * p.ink, 0.055 + 0.02 * p.ink, 1); place(0, p.grind > 0.5); },
      tick: (p, t) => { if (P.grind > 0.5) place(t, true); },
    };
  },
};
