// B · 石与墨 — one world for the web and the app.
// Everything stands on the campus's own paving. Five functions are five places on one table,
// joined by the path; moving between them is a camera move, never a cut:
//   日程 schedule  — the path itself: one slab per period (海南黑 = class, 芝麻白 = break); the slab you are on is wet
//   专注 focus     — the inkstone: grinding = focusing; the ink you make stays
//   通知 notify    — drops of ink falling into the inkstone's pool; during focus they wait on the rim
//   确认 confirm   — slips on paper; confirming = pressing the HAIZ seal; revoking leaves a stroke
//   历史 history   — the garden rock: every confirmed change wears one more hole through it
// Behind it all lies the 砚池 (the campus pond the inkstone is named after): the same ink at campus scale.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { stoneMaterial } from "../assets/stone.js";
import inkstoneAsset from "../assets/inkstone.js";
import taihuAsset from "../assets/taihu.js";
import { sealStone, impressionCanvas } from "../assets/seal.js";
import { canvas, tex, rng, fbm3 } from "../assets/kit.js";

const SERIF = `"Noto Serif SC","Source Han Serif SC","Songti SC",serif`, SANS = `"Noto Sans CJK SC","Noto Sans SC",sans-serif`;
export const INK = "#1b1a18", CINNABAR = "#b8322a";

// ---------- shared data (a fictional Wednesday; nothing here is real student data) ----------
export function initialState() {
  return {
    day: "周三 · 12 月 5 日",
    now: 3, // index of the current period
    periods: [
      { t: "07:30", name: "早读", kind: "break" }, { t: "08:00", name: "数学", kind: "class" }, { t: "08:50", name: "数学", kind: "class" },
      { t: "09:50", name: "英语", kind: "class" }, { t: "10:40", name: "语文", kind: "class" }, { t: "12:00", name: "午休", kind: "break" },
      { t: "14:30", name: "化学", kind: "class" }, { t: "15:20", name: "物理实验", kind: "class", id: "lab" }, { t: "16:40", name: "社团", kind: "break" },
    ],
    focus: { on: false, minutes: 0, ink: 0.35, sessions: 1 },
    queue: [
      { id: "n1", from: "教务处", text: "物理实验改到周四第 6 节", slip: { id: "s1", text: "物理实验 · 周三第 8 节 → 周四第 6 节", effect: "move-lab" } },
      { id: "n2", from: "校医室", text: "体检回执周五前交班主任", slip: { id: "s2", text: "体检回执 · 周五前交" } },
      { id: "n3", from: "学生会", text: "社团招新周四 16:40，艺术楼", slip: { id: "s3", text: "社团招新 · 周四 16:40 去不去" } },
      { id: "n4", from: "天气", text: "午后雷阵雨，课间操改在室内" },
    ],
    pool: [],       // notifications that have landed (read or unread)
    held: [],       // notifications waiting on the rim during focus
    slips: [],      // {id,text,state:'open'|'sealed'|'declined'|'revoked'}
    history: [
      { when: "11-28", what: "物理实验 · 周二第 3 节 → 周三第 7 节", how: "教务处调整，已盖印" },
      { when: "12-02", what: "物理实验 · 换到实验楼 3F", how: "教务处调整，已盖印" },
    ],
  };
}

// ---------- small helpers ----------
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
function tween(list, ms, fn, done) { list.push({ s: performance.now(), ms, fn, done }); }
/** engraved text: dark fill with a light lower-right edge, as if cut into stone */
function engraved(text, sub, { w = 512, h = 256, dark = false } = {}) {
  const c = canvas(w, h), g = c.getContext("2d");
  g.textBaseline = "middle";
  const draw = (fn) => { g.save(); fn(); g.restore(); };
  const ink = dark ? "rgba(230,226,215,.82)" : "rgba(28,27,25,.78)", lip = dark ? "rgba(0,0,0,.55)" : "rgba(255,255,255,.65)";
  draw(() => { g.font = `600 ${h * 0.34}px ${SERIF}`; g.fillStyle = lip; g.fillText(text, w * 0.08 + 2, h * 0.42 + 2); g.fillStyle = ink; g.fillText(text, w * 0.08, h * 0.42); });
  draw(() => { g.font = `${h * 0.16}px ${SANS}`; g.fillStyle = ink; g.globalAlpha = 0.8; g.fillText(sub, w * 0.08, h * 0.76); });
  return c;
}
function slipCanvas(text, state) {
  const w = 1400, h = 260, c = canvas(w, h), g = c.getContext("2d"), r = rng(text.length);
  // xuan-like slip: warm, fibrous, deckled ends
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const n = fbm3(x / 40, y / 40, 1, 3) * 0.5 + fbm3(x / 3, y / 9, 2, 2) * 0.3, i = (y * w + x) * 4, v = 226 + n * 18; img.data[i] = v; img.data[i + 1] = v - 9; img.data[i + 2] = v - 24; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  g.fillStyle = INK; g.textBaseline = "middle"; g.font = `500 52px ${SERIF}`; g.globalAlpha = state === "declined" ? 0.35 : 0.9;
  g.fillText(text, 48, h / 2 + 2); g.globalAlpha = 1;
  if (state === "revoked") { g.strokeStyle = INK; g.lineWidth = 9; g.lineCap = "round"; g.beginPath(); g.moveTo(36, h * 0.58); g.bezierCurveTo(w * 0.3, h * 0.48, w * 0.6, h * 0.62, w * 0.8, h * 0.5); g.stroke(); }
  return c;
}

// ---------- the world ----------
export function createWorld(stage, { density = "web", labels = null } = {}) {
  const { scene } = stage, S = initialState(), anims = [], listeners = new Set(), root = new THREE.Group(); scene.add(root);
  const emit = (ev) => listeners.forEach((f) => f(ev, S));

  // the pond behind: dark water, slow ripple normals, basalt edging (砚池)
  const water = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 1.5, 1, 1), new THREE.MeshStandardMaterial({ color: "#0a0c0d", roughness: 0.22, metalness: 0, envMapIntensity: 0.18 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0.02, -1.85); water.receiveShadow = true;
  const wu = { uT: { value: 0 } };
  water.material.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, wu); sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;").replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWp = (modelMatrix*vec4(transformed,1.)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uT; varying vec3 vWp;").replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n vec2 q = vWp.xz*6.; normal = normalize(normal + vec3(sin(q.x+uT*.7)*cos(q.y*1.3-uT*.5), 0., cos(q.x*.8-uT*.6)*sin(q.y+uT*.4))*.04);"); };
  root.add(water);
  const edgeMat = stoneMaterial("basalt", 1.5);
  const eg = new RoundedBoxGeometry(0.6, 0.12, 0.3, 2, 0.02);
  for (let i = 0; i < 13; i++) for (const z of [-1.0, -2.7]) { const b = new THREE.Mesh(eg, edgeMat); b.position.set(-3.6 + i * 0.6, 0.0, z); b.rotation.y = (rng(i * 7 + (z < -2 ? 3 : 0))() - 0.5) * 0.03; b.receiveShadow = true; root.add(b); }
  for (let i = 0; i < 5; i++) for (const x of [-3.9, 3.9]) { const b = new THREE.Mesh(eg, edgeMat); b.rotation.y = Math.PI / 2; b.position.set(x, 0.0, -1.25 - i * 0.3); b.receiveShadow = true; root.add(b); }

  // 日程: the path of slabs, one per period
  const path = new THREE.Group(); root.add(path);
  const slabs = S.periods.map((p, i) => {
    const mat = stoneMaterial(p.kind === "class" ? "basalt" : "sesame", 1.2);
    const m = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.06, 0.34, 2, 0.012), mat); m.receiveShadow = true;
    const dec = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: tex(engraved(p.name, p.t, { dark: p.kind === "class" })), transparent: true, depthWrite: false, toneMapped: false }));
    dec.rotation.x = -Math.PI / 2; dec.position.y = 0.031; m.add(dec);
    m.position.set(-2.4 + i * 0.6, 0.03, 0.78); path.add(m);
    return { m, mat, dec, p };
  });
  const setPath = (instant) => slabs.forEach((s, i) => {
    const wet = i === S.now ? 1 : 0, wear = i < S.now ? 0.55 : 0;
    const u = s.mat.userData.u;
    if (instant) { u.uWet.value = wet; u.uWear.value = wear; }
    else { const w0 = u.uWet.value, r0 = u.uWear.value; tween(anims, 700, (k) => { u.uWet.value = w0 + (wet - w0) * k; u.uWear.value = r0 + (wear - r0) * k; }); }
  });

  // 专注 + 通知: the inkstone on a 芝麻白 plinth
  const ink = inkstoneAsset.build(), inkP = { ink: S.focus.ink, grind: 0 };
  ink.update(inkP); ink.object.position.set(-1.25, 0.05, -0.2); ink.object.rotation.y = 0.12; root.add(ink.object);
  const plinth = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.05, 1.0, 2, 0.01), stoneMaterial("sesame", 1.4)); plinth.position.set(-1.25, 0.025, -0.2); plinth.receiveShadow = true; root.add(plinth);
  const poolAt = () => ink.object.localToWorld(new THREE.Vector3(0, 0.075 - 0.042 + 0.034 * inkP.ink + 0.002, -0.33 + 0.03 + 0.1));
  const drops = [];
  const dropMat = new THREE.MeshPhysicalMaterial({ color: "#060607", roughness: 0.05, clearcoat: 1 });
  const ringMat = new THREE.MeshBasicMaterial({ color: "#8a8f96", transparent: true, opacity: 0.0, depthWrite: false });
  function ripple(at, strength = 1) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.98, 1, 48), ringMat.clone()); ring.rotation.x = -Math.PI / 2; ring.position.copy(at); root.add(ring);
    tween(anims, 1400, (k) => { const r = 0.008 + k * 0.07 * strength; ring.scale.set(r, r * 0.5, 1); ring.material.opacity = (1 - k) * 0.7; }, () => { root.remove(ring); ring.geometry.dispose(); });
  }
  function fall(n, toRim) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.012, 20, 14), dropMat); d.scale.y = 1.25; root.add(d); d.castShadow = true;
    const end = toRim ? ink.object.localToWorld(new THREE.Vector3(-0.19 + S.held.length * 0.035, 0.088, -0.31)) : poolAt();
    const start = end.clone().add(new THREE.Vector3(0, 0.9, 0));
    tween(anims, 650, (k) => { d.position.lerpVectors(start, end, k * k); }, () => {
      if (toRim) { d.scale.set(1, 0.7, 1); drops.push({ d, n, held: true }); }
      else { root.remove(d); ripple(end); inkP.ink = Math.min(1, inkP.ink + 0.015); ink.update(inkP); }
    });
  }

  // 确认: paper and seal
  const desk = new THREE.Group(); desk.position.set(0.25, 0, -0.15); root.add(desk);
  const paper = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.004, 0.86), new THREE.MeshStandardMaterial({ color: "#efe8d8", roughness: 0.95 })); paper.position.y = 0.002; paper.receiveShadow = true; desk.add(paper);
  const seal = sealStone(); seal.grp.scale.setScalar(0.8); const sealRest = new THREE.Vector3(0.56, 0.003, -0.22); seal.grp.position.copy(sealRest); desk.add(seal.grp);
  const slipObjs = new Map();
  const slipPos = (i) => new THREE.Vector3(-0.08, 0.006 + i * 0.0006, -0.3 + i * 0.15);
  function addSlip(s) {
    const i = S.slips.length - 1, mat = new THREE.MeshStandardMaterial({ map: tex(slipCanvas(s.text, "open")), roughness: 0.9 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.134), mat); m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, opacity: 0 })); mark.position.set(0.305, 0, 0.0008); m.add(mark);
    const to = slipPos(i), from = to.clone().add(new THREE.Vector3(-0.5, 0.25, 0)); m.position.copy(from); m.rotation.z = 0.3;
    tween(anims, 700, (k) => { const e = ease(k); m.position.lerpVectors(from, to, e); m.rotation.z = 0.3 * (1 - e) + (rng(i + 3)() - 0.5) * 0.04 * e; });
    desk.add(m); slipObjs.set(s.id, { m, mat, mark });
  }
  function pressSeal(id, then) {
    const o = slipObjs.get(id); if (!o) return;
    const at = o.m.position.clone().add(new THREE.Vector3(0.305, 0, 0)), hover = at.clone().add(new THREE.Vector3(0, 0.12, 0)), p0 = seal.grp.position.clone();
    // the mark printed by the seal on the slip, 1:1 with the stone's face
    o.mark.material.map = tex(impressionCanvas({ size: 256, ink: 0.85, seed: id.length + 3 })); o.mark.material.needsUpdate = true;
    tween(anims, 600, (k) => seal.grp.position.lerpVectors(p0, hover, ease(k)), () =>
      tween(anims, 260, (k) => seal.grp.position.lerpVectors(hover, at.clone().setY(0.0065), k * k), () => {
        o.mark.material.opacity = 1;
        tween(anims, 300, () => {}, () => tween(anims, 700, (k) => seal.grp.position.lerpVectors(at.clone().setY(0.0065), sealRest, ease(k)), then));
      }));
  }

  // 历史: the rock on its basalt disc
  const rock = taihuAsset.build(), rockP = { holes: S.history.length, ridge: 1, seed: 7, res: "预览 40" };
  rock.update(rockP); rock.object.scale.setScalar(0.5); rock.object.position.set(1.75, 0, -0.35); root.add(rock.object);
  function wear() { // one more hole, worn through in steps you can see
    const n0 = rockP.holes, steps = [0.35, 0.6, 0.85, 1];
    steps.forEach((f, i) => setTimeout(() => { rockP.holes = n0 + f; rock.update({ ...rockP }); }, 300 + i * 330));
  }

  // ---------- stations: where the camera stands for each function, per density ----------
  const ST = {
    overview: { web: [[0.1, 0.1, -0.5], 9.0, 0.0, 0.78], app: [[0, 0.1, -0.1], 13, 0.0, 0.95] },
    schedule: { web: [[0.1, 0.05, 0.8], 5.4, 0.0, 0.8], app: [[-0.9, 0.05, 0.78], 3.4, -0.5, 0.75] },
    focus: { web: [[-1.25, 0.08, -0.2], 1.75, 0.35, 0.72], app: [[-1.25, 0.08, -0.18], 2.0, 0.0, 1.0] },
    notify: { web: [[-1.25, 0.05, -0.3], 1.7, 0.2, 0.9], app: [[-1.25, 0.05, -0.36], 1.25, 0.0, 1.15] },
    confirm: { web: [[0.32, 0.02, -0.14], 2.4, -0.15, 0.95], app: [[0.22, 0.02, -0.1], 2.1, 0.0, 1.2] },
    history: { web: [[1.75, 0.35, -0.35], 2.2, -0.35, 0.3], app: [[1.75, 0.33, -0.35], 2.0, 0.0, 0.32] },
  };
  let station = "overview";
  function go(name, ms = 1400) { station = name; const f = ST[name][density]; emit({ type: "station", name }); return stage.frame(f[0], f[1], f[2], f[3], ms); }

  // ---------- actions ----------
  const A = {
    setNow(i) { S.now = Math.max(0, Math.min(S.periods.length - 1, i)); setPath(false); emit({ type: "now" }); },
    startFocus() { if (S.focus.on) return; S.focus.on = true; inkP.grind = 1; ink.update(inkP); emit({ type: "focus" }); },
    stopFocus() {
      if (!S.focus.on) return; S.focus.on = false; S.focus.sessions++; inkP.grind = 0; ink.update(inkP);
      // held drops slide off the rim into the pool, one by one
      const held = drops.filter((d) => d.held); held.forEach((h, i) => setTimeout(() => { const s = h.d.position.clone(), e = poolAt(); tween(anims, 500, (k) => { h.d.position.lerpVectors(s, e, k); h.d.position.y += Math.sin(Math.PI * k) * 0.05; }, () => { root.remove(h.d); ripple(e); }); }, 250 + i * 380));
      drops.length = 0; S.pool.push(...S.held); S.held.forEach((n) => n.slip && A._slip(n.slip)); S.held = [];
      emit({ type: "focus" });
    },
    notify() {
      const n = S.queue.shift(); if (!n) return null;
      n.at = S.periods[S.now].t;
      if (S.focus.on) { fall(n, true); S.held.push(n); }
      else { fall(n, false); S.pool.push(n); if (n.slip) setTimeout(() => A._slip(n.slip), 700); }
      emit({ type: "notify", n }); return n;
    },
    _slip(s) { if (S.slips.find((x) => x.id === s.id)) return; S.slips.push({ ...s, state: "open" }); addSlip(s); emit({ type: "slip" }); },
    confirm(id) {
      const s = S.slips.find((x) => x.id === id); if (!s || s.state !== "open") return; s.state = "sealing"; emit({ type: "slip" });
      pressSeal(id, () => {
        s.state = "sealed"; emit({ type: "slip" });
        if (s.effect === "move-lab") A._moveLab(s);
      });
    },
    decline(id) {
      const s = S.slips.find((x) => x.id === id); if (!s || s.state !== "open") return; s.state = "declined";
      const o = slipObjs.get(id); o.mat.map = tex(slipCanvas(s.text, "declined")); const p0 = o.m.position.clone(), p1 = p0.clone().add(new THREE.Vector3(-0.3, 0, 0.02));
      tween(anims, 600, (k) => o.m.position.lerpVectors(p0, p1, ease(k))); emit({ type: "slip" });
    },
    revoke(id) {
      const s = S.slips.find((x) => x.id === id); if (!s || s.state !== "sealed") return; s.state = "revoked";
      const o = slipObjs.get(id); o.mat.map?.dispose(); o.mat.map = tex(slipCanvas(s.text, "revoked")); o.mat.needsUpdate = true;
      o.mark.material.map = tex(impressionCanvas({ size: 256, ink: 0.85, seed: id.length + 3, ghost: 1 })); o.mark.material.needsUpdate = true;
      S.history.push({ when: "12-05", what: s.text, how: "撤销，留墨线" }); wear(); rockP.holes; emit({ type: "history" });
    },
    // the one confirmation that touches three functions: the slab leaves today's path, the rock wears a hole, history gains a line
    _moveLab(s) {
      const k = slabs.findIndex((x) => x.p.id === "lab"); if (k < 0) return;
      const sl = slabs[k], p0 = sl.m.position.clone(), up = p0.clone().add(new THREE.Vector3(0, 0.25, 0)), away = new THREE.Vector3(2.15, 0.03, 1.32);
      tween(anims, 600, (t) => sl.m.position.lerpVectors(p0, up, ease(t)), () => tween(anims, 1000, (t) => { sl.m.position.lerpVectors(up, away, ease(t)); sl.m.rotation.y = -0.5 * ease(t); }, () => {
        sl.dec.material.map = tex(engraved("物理实验", "→ 周四 6", { dark: true })); sl.dec.material.needsUpdate = true;
      }));
      S.periods[k] = { ...S.periods[k], name: "自习", moved: true, kind: "break" };
      const ns = { m: new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.06, 0.34, 2, 0.012), stoneMaterial("sesame", 1.2)) };
      ns.m.position.copy(p0).add(new THREE.Vector3(0, -0.08, 0)); ns.m.receiveShadow = true;
      const dec = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: tex(engraved("自习", S.periods[k].t)), transparent: true, depthWrite: false, toneMapped: false })); dec.rotation.x = -Math.PI / 2; dec.position.y = 0.031; ns.m.add(dec);
      path.add(ns.m); tween(anims, 800, (t) => { ns.m.position.y = p0.y - 0.08 + 0.08 * ease(t); });
      slabs[k] = { m: ns.m, mat: ns.m.material, dec, p: S.periods[k] };
      S.history.push({ when: "12-05", what: s.text, how: "教务处调整，已盖印" }); wear();
      emit({ type: "history" }); emit({ type: "now" });
    },
    go,
  };

  // ---------- labels anchored in the world (HTML, so they stay sharp and accessible) ----------
  const anchors = [];
  function anchor(el, get) { anchors.push({ el, get }); }
  const v = new THREE.Vector3();
  stage.onTick((t, dt) => {
    wu.uT.value = t;
    const now = performance.now();
    for (let i = anims.length - 1; i >= 0; i--) { const a = anims[i], k = Math.min(1, (now - a.s) / a.ms); a.fn(k); if (k >= 1) { anims.splice(i, 1); a.done && a.done(); } }
    if (S.focus.on) { ink.tick(inkP, t); S.focus.minutes += dt / 1000; // 1 s on screen = 1 min of focus in the sample
      inkP.ink = Math.min(1, inkP.ink + dt / 1000 / 90); ink.update(inkP); if (Math.floor(S.focus.minutes) !== S.focus._m) { S.focus._m = Math.floor(S.focus.minutes); emit({ type: "tick" }); } }
    const r = stage.renderer.domElement.getBoundingClientRect();
    for (const a of anchors) { const p = a.get(); if (!p) { a.el.style.opacity = 0; continue; } v.copy(p).project(stage.cam); a.el.style.transform = `translate(${((v.x + 1) / 2) * r.width}px, ${((1 - v.y) / 2) * r.height}px)`; a.el.style.opacity = v.z < 1 ? "" : 0; }
  });
  setPath(true);
  stage.shadows(root);
  return {
    S, A, go, ST, anchor, on: (f) => listeners.add(f), get station() { return station; },
    points: {
      slab: (i) => slabs[i] && slabs[i].m.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.08, 0)),
      pool: () => poolAt().add(new THREE.Vector3(0, 0, -0.12)), inkstone: () => ink.object.position.clone().add(new THREE.Vector3(0.0, 0.1, 0.25)),
      slip: (id) => { const o = slipObjs.get(id); return o && o.m.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0.36, 0.0, 0)); },
      rock: () => rock.object.position.clone().add(new THREE.Vector3(0.25, 0.55, 0)),
    },
    pickables: { inkstone: ink.object, rock: rock.object, desk },
  };
}
