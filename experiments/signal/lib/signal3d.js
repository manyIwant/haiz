// HAIZ · Signal — shared 3D + data layer for the visual experiments (web + app).
// Everything drawn here comes from files already in the repository:
//   lanren/assets/tree.glb, island.glb, rosettes.bin, tree.json   (the V4 榄仁, Blender build)
//   lanren/assets/campus-v3/architecture.glb                      (the campus buildings, Blender V3)
//   assets/walk/campus.json                                       (plan: roads, lawns, 300 trees)
//   lanren/rings/data/climate.bin + climate.json                  (ERA5 daily climate since 1940)
// The look is new; the geometry and the numbers are not invented.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export const PALETTE = {
  ink: new THREE.Color("#0b0c0b"),
  bone: new THREE.Color("#ece8df"),
  leaf: new THREE.Color("#a4d27c"),
  red: new THREE.Color("#ff4b1f"),
  ember: new THREE.Color("#ffb37a"),
};

export function rootURL() {
  const m = document.querySelector('meta[name="haiz-root"]');
  return m ? m.content : "../../";
}

// ---- byte-counting fetch, so a preloader can show real progress ----
export function makeLoader(onProgress) {
  const files = new Map();
  const report = () => {
    let got = 0, total = 0;
    for (const f of files.values()) { got += f.got; total += f.total || f.guess; }
    onProgress && onProgress(total ? Math.min(1, got / total) : 0, got);
  };
  async function get(path, guess) {
    const rec = { got: 0, total: 0, guess };
    files.set(path, rec);
    const packed = isPacked(path);
    if (packed) rec.guess = guess * 1.37;
    const res = await fetch(rootURL() + path + (packed ? ".json" : ""));
    if (!res.ok) throw new Error(path + " " + res.status);
    rec.total = +res.headers.get("content-length") || 0;
    if (!res.body) { const b = await res.arrayBuffer(); rec.got = b.byteLength; report(); return b; }
    const reader = res.body.getReader(); const parts = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); rec.got += value.length; report();
    }
    const out = new Uint8Array(rec.got); let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    rec.total = rec.got; report();
    return packed ? unpackB64(out) : out.buffer;
  }
  return { get };
}

// Hosts that serve no .glb/.bin get each binary as <name>.json = {"b64": "..."} (see tools/pack-artifact.sh).
export const isPacked = (path) => /\.(glb|bin)$/.test(path) && (document.querySelector('meta[name="haiz-pack"]') || {}).content === "b64";
export function unpackB64(bytes) {
  const s = JSON.parse(new TextDecoder().decode(bytes)).b64;
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

const gltf = new GLTFLoader();
gltf.setMeshoptDecoder(MeshoptDecoder);
export const parseGLB = (buf) => new Promise((ok, no) => gltf.parse(buf, "", (g) => ok(g.scene), no));

// ---- climate.bin: column-major, little endian; type max = missing ----
export function decodeClimate(buf, meta) {
  const dv = new DataView(buf); const n = meta.days; let o = 0; const out = {};
  const size = { Int16: 2, Uint16: 2, Uint8: 1 }, miss = { Int16: 32767, Uint16: 65535, Uint8: 255 };
  for (const f of meta.fields) {
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = f.type === "Int16" ? dv.getInt16(o, true) : f.type === "Uint16" ? dv.getUint16(o, true) : dv.getUint8(o);
      a[i] = v === miss[f.type] ? NaN : v / f.scale;
      o += size[f.type];
    }
    out[f.name] = a;
  }
  const t0 = Date.UTC(...meta.start.split("-").map((x, i) => (i === 1 ? x - 1 : +x)));
  out.date = (i) => new Date(t0 + i * 864e5);
  out.days = n;
  return out;
}

// ---- tree: bark as a lit silhouette, leaves as points from the real rosettes ----
const barkVS = `
varying vec3 vN; varying vec3 vW; varying vec3 vV;
void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal);
 vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }`;
const barkFS = `
uniform vec3 uBase; uniform vec3 uRim; uniform vec3 uKey; uniform float uInk; uniform float uFade;
varying vec3 vN; varying vec3 vW; varying vec3 vV;
void main(){ vec3 n=normalize(vN); float f=pow(1.-max(dot(n,vV),0.),2.2);
 float k=max(dot(n,normalize(vec3(-.4,.7,-.6))),0.);
 vec3 c = uBase*(.35+.65*k) + uKey*k*.18 + uRim*f*.75;
 c = mix(c, vec3(.045), uInk);
 if(uFade<.01) discard;
 gl_FragColor=vec4(c,uFade); }`;

const leafVS = `
attribute float aEmerge; attribute float aRand; attribute float aSize; attribute float aShell;
uniform float uGrow; uniform float uTurn; uniform float uFall; uniform float uTime; uniform float uPx; uniform float uFade;
varying vec3 vC; varying float vA;
uniform vec3 uLeaf; uniform vec3 uRed; uniform vec3 uInkC; uniform float uInk;
void main(){
  float g = smoothstep(aEmerge-.06, aEmerge+.02, uGrow);
  vec3 p = position;
  // wind: a slow sway that grows with height
  p.x += sin(uTime*.9 + p.y*.35 + aRand*6.28)*.08*(p.y*.08);
  p.z += cos(uTime*.7 + p.x*.30 + aRand*6.28)*.06*(p.y*.08);
  // fall: leaves whose random rank is below uFall drop and drift
  float fallen = smoothstep(aRand-.08, aRand, uFall);
  float drop = fallen * (p.y + .85) * smoothstep(0., 1., fract(uFall*1.7 + aRand));
  p.y -= fallen * (p.y + .8);
  p.x += fallen * sin(aRand*40.)*2.5; p.z += fallen*cos(aRand*33.)*2.5;
  vec4 mv = viewMatrix*modelMatrix*vec4(p,1.);
  gl_Position = projectionMatrix*mv;
  float turn = smoothstep(aRand*.7, aRand*.7+.3, uTurn);
  vec3 c = mix(uLeaf*(.75+.5*aShell), uRed*(.85+.3*aRand), turn);
  c = mix(c, uInkC, uInk);
  vC = c;
  vA = g * uFade * (1. - fallen*.35);
  gl_PointSize = aSize * uPx * g * (60. / -mv.z);
}`;
const leafFS = `
varying vec3 vC; varying float vA;
void main(){ vec2 d=gl_PointCoord-.5; float r=dot(d,d); if(r>.25) discard;
  float a = smoothstep(.25,.05,r)*vA; if(a<.02) discard; gl_FragColor=vec4(vC,a); }`;

export function buildTree(treeScene, islandScene, rosettes, meta) {
  const group = new THREE.Group();
  const barkU = { uBase: { value: new THREE.Color("#2e241e") }, uRim: { value: new THREE.Color("#c4552c") }, uKey: { value: new THREE.Color("#fff1dc") }, uInk: { value: 0 }, uFade: { value: 1 } };
  const barkMat = new THREE.ShaderMaterial({ vertexShader: barkVS, fragmentShader: barkFS, uniforms: barkU, transparent: true });
  treeScene.traverse((o) => { if (o.isMesh) o.material = barkMat; });
  group.add(treeScene);
  const islandU = { ...barkU, uBase: { value: new THREE.Color("#141311") }, uRim: { value: new THREE.Color("#2a1d14") }, uFade: { value: 1 } };
  const islandMat = new THREE.ShaderMaterial({ vertexShader: barkVS, fragmentShader: barkFS, uniforms: islandU, transparent: true });
  islandScene.traverse((o) => { if (o.isMesh) o.material = islandMat; });
  group.add(islandScene);

  // leaves: each rosette becomes a few points, jittered around its centre along its direction
  const S = meta.rosetteStride, N = rosettes.length / S, PER = 4;
  const [e0, e1] = meta.growth.emergeRange;
  const pos = new Float32Array(N * PER * 3), em = new Float32Array(N * PER), rnd = new Float32Array(N * PER), sz = new Float32Array(N * PER), sh = new Float32Array(N * PER);
  let k = 0, seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) {
    const b = i * S;
    const px = rosettes[b], py = rosettes[b + 1], pz = rosettes[b + 2];
    const s = rosettes[b + 6], te = rosettes[b + 9], rr = rosettes[b + 11], shell = rosettes[b + 15];
    for (let j = 0; j < PER; j++) {
      const a = rand() * 6.283, r = s * (0.35 + rand() * 0.9);
      pos[k * 3] = px + Math.cos(a) * r; pos[k * 3 + 1] = py + (rand() - 0.5) * s * 0.6; pos[k * 3 + 2] = pz + Math.sin(a) * r;
      em[k] = Math.min(1, Math.max(0, (te - e0) / (e1 - e0)));
      rnd[k] = (rr + rand()) % 1; sz[k] = 0.55 + s * 0.9 + rand() * 0.4; sh[k] = isFinite(shell) ? Math.min(1, Math.max(0, shell)) : 0.5;
      k++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aEmerge", new THREE.BufferAttribute(em, 1));
  g.setAttribute("aRand", new THREE.BufferAttribute(rnd, 1));
  g.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));
  g.setAttribute("aShell", new THREE.BufferAttribute(sh, 1));
  const leafU = {
    uGrow: { value: 1 }, uTurn: { value: 0 }, uFall: { value: 0 }, uTime: { value: 0 }, uPx: { value: 1 }, uFade: { value: 1 },
    uLeaf: { value: PALETTE.leaf.clone() }, uRed: { value: PALETTE.red.clone() }, uInkC: { value: new THREE.Color("#120d0a") }, uInk: { value: 0 },
  };
  const leaves = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: leafVS, fragmentShader: leafFS, uniforms: leafU, transparent: true, depthWrite: false }));
  leaves.frustumCulled = false;
  group.add(leaves);
  return { group, barkU, islandU, leafU, leafCount: N * PER, rosetteCount: N };
}

// ---- campus: buildings rise floor by floor; above the construction front only floor lines remain ----
const buildVS = `
varying vec3 vW; varying vec3 vN;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;
const buildFS = `
uniform float uBuild; uniform float uDelay; uniform float uY0; uniform float uY1; uniform vec3 uBone; uniform vec3 uFront; uniform vec3 uGhost; uniform float uFade; uniform vec3 uTint;
varying vec3 vW; varying vec3 vN;
void main(){
  float t = clamp((uBuild - uDelay)/.42, 0., 1.);
  float cut = mix(uY0-.2, uY1+.4, t);
  vec3 n = normalize(vN);
  if(vW.y > cut){
    float floorLine = step(fract((vW.y-uY0)/3.6), .05);
    float col = step(fract(vW.x/7.)+0., .02) + step(fract(vW.z/7.), .02);
    float a = max(floorLine, col*.6) * (t>0.? .9 : .25);
    if(a < .1 || uFade<.01) discard;
    gl_FragColor = vec4(uGhost, uFade); return;
  }
  float k = .55 + .45*max(dot(n, normalize(vec3(.5,.8,.35))),0.);
  float up = .8 + .2*n.y;
  vec3 c = uBone*uTint*k*up;
  float front = smoothstep(.9, 0., cut - vW.y) * step(t, .999);
  c = mix(c, uFront, front);
  gl_FragColor = vec4(c, uFade);
}`;

export function buildCampus(archScene, campus) {
  const OX = 900, OY = 784, S = 0.167;
  const wx = (px) => (px - OX) * S, wz = (py) => -(py - OY) * S;
  const lan = campus.buildings.find((b) => b.id === "lanshu");
  const cx = wx((lan.rect[0] + lan.rect[2]) / 2), cz = wz((lan.rect[1] + lan.rect[3]) / 2);
  const root = new THREE.Group();
  root.position.set(-cx, 0, -cz); // the century tree is the origin of the world
  const uniforms = []; const sites = [];
  archScene.traverse((n) => { if (n.name && n.name.startsWith("SITE_")) sites.push(n); });
  archScene.updateWorldMatrix(true, true);
  let tris = 0;
  const shared = { uBuild: { value: 0 }, uFade: { value: 1 } };
  const make = (delay, y0, y1, tint) => {
    const u = { uBuild: shared.uBuild, uFade: shared.uFade, uDelay: { value: delay }, uY0: { value: y0 }, uY1: { value: y1 },
      uBone: { value: PALETTE.bone.clone() }, uFront: { value: PALETTE.red.clone() }, uGhost: { value: new THREE.Color("#3b3a36") }, uTint: { value: new THREE.Color(tint) } };
    uniforms.push(u);
    return new THREE.ShaderMaterial({ vertexShader: buildVS, fragmentShader: buildFS, uniforms: u, transparent: false, side: THREE.DoubleSide });
  };
  // order of construction: from the tree outwards
  const withD = sites.map((s) => { const b = new THREE.Box3().setFromObject(s); const c = b.getCenter(new THREE.Vector3()); return { s, b, d: Math.hypot(c.x - cx, c.z - cz) }; });
  const maxD = Math.max(...withD.map((x) => x.d)) || 1;
  for (const { s, b, d } of withD) {
    const mat = make((d / maxD) * 0.58, b.min.y, b.max.y, "#ffffff");
    s.traverse((o) => { if (o.isMesh) { o.material = mat; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
  }
  // any mesh outside a SITE_ node still gets a material
  const loose = make(0.3, 0, 30, "#ffffff");
  archScene.traverse((o) => { if (o.isMesh && !(o.material && o.material.uniforms && o.material.uniforms.uDelay)) { o.material = loose; } });
  root.add(archScene);

  // plan: flat fields as dark planes with a bright hairline edge
  const planMat = (hex) => new THREE.MeshBasicMaterial({ color: hex, transparent: true });
  const lineMat = new THREE.LineBasicMaterial({ color: "#6d665c", transparent: true });
  const plan = new THREE.Group();
  const quad = (r, y, hex) => {
    const w = Math.abs(r[2] - r[0]) * S, d = Math.abs(r[3] - r[1]) * S;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), planMat(hex));
    m.rotation.x = -Math.PI / 2; m.position.set(wx((r[0] + r[2]) / 2), y, wz((r[1] + r[3]) / 2));
    plan.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), lineMat);
    e.rotation.copy(m.rotation); e.position.copy(m.position); e.position.y += 0.02; plan.add(e);
  };
  for (const r of campus.roads) quad(r.rect, 0.02, "#1d1c1a");
  for (const l of campus.lawns) quad(l.rect, 0.04, "#15201a");
  for (const f of campus.fields) quad(f.rect, 0.03, "#2a1a14");
  for (const w of campus.water) quad(w.rect, 0.01, "#0f1a20");
  root.add(plan);

  // 300 surveyed trees: points; the 榄仁 among them wear the winter red
  const tp = new Float32Array(campus.trees.length * 3), tc = new Float32Array(campus.trees.length * 3);
  campus.trees.forEach((t, i) => {
    tp[i * 3] = wx(t.p[0]); tp[i * 3 + 1] = 4 + 2 * (t.h || 1); tp[i * 3 + 2] = wz(t.p[1]);
    const c = t.t === "terminalia" ? PALETTE.red : t.t === "palm" ? new THREE.Color("#a7c46a") : PALETTE.leaf;
    tc[i * 3] = c.r; tc[i * 3 + 1] = c.g; tc[i * 3 + 2] = c.b;
  });
  const tg = new THREE.BufferGeometry();
  tg.setAttribute("position", new THREE.BufferAttribute(tp, 3));
  tg.setAttribute("color", new THREE.BufferAttribute(tc, 3));
  const trees = new THREE.Points(tg, new THREE.PointsMaterial({ size: 3.2, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
  root.add(trees);

  const bounds = new THREE.Box3().setFromObject(archScene).translate(new THREE.Vector3(-cx, 0, -cz));
  return {
    root, shared, plan, trees, lineMat,
    stats: { sites: sites.length, tris: Math.round(tris), trees: campus.trees.length, terminalia: campus.trees.filter((t) => t.t === "terminalia").length },
    bounds,
    setFade(f) {
      shared.uFade.value = f; root.visible = f > 0.01;
      plan.children.forEach((m) => { m.material.opacity = f; });
      trees.material.opacity = 0.9 * f;
    },
  };
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
