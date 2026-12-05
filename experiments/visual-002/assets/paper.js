// C · 答题卡 — printed school paper as a material. Three objects, all drawn from code:
//   答题卡 sheet  — a printed bubble form; a pencil fills bubbles (confirming = filling in, by hand)
//   复写本 carbon — a duplicate book: every revision leaves a fainter blue copy underneath (history)
//   折页   fold   — an accordion strip, one panel per day; it folds shut into a booklet (schedule)
// The print colour is answer-sheet red (#d8484e), graphite is the only "ink" the user owns.
import * as THREE from "three";
import { canvas, tex, rng, fbm3 } from "./kit.js";

export const RED = "#c8363d", GRAPHITE = "#3b3d42", CARBON = "#2f4a9a";
const FONT = `"Noto Sans CJK SC","Source Han Sans SC","PingFang SC",sans-serif`;

let FIBRE = null;
/** paper fibre: faint long fibres + cloudy formation, used as the base of every sheet */
export function fibre(S = 512) {
  if (FIBRE) return FIBRE;
  const c = canvas(S), g = c.getContext("2d"), img = g.createImageData(S, S), r = rng(17);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const n = fbm3(x / 50, y / 50, 1, 4) * 0.5 + fbm3(x / 6, y / 6, 2, 2) * 0.25, i = (y * S + x) * 4, v = 243 + n * 14; img.data[i] = v; img.data[i + 1] = v - 3; img.data[i + 2] = v - 10; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  g.lineWidth = 0.6;
  for (let i = 0; i < 700; i++) { const x = r() * S, y = r() * S, a = r() * 6.28, l = 4 + r() * 14; g.strokeStyle = `rgba(150,140,120,${0.05 + r() * 0.08})`; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 0.6) * l * 0.6, y + Math.sin(a + 0.6) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  FIBRE = c; return c;
}

/** graphite fill of one bubble: hatched strokes, darker where they overlap, never perfectly inside the line */
export function pencilFill(g, cx, cy, rx, ry, { pressure = 0.8, seed = 1, progress = 1 } = {}) {
  const r = rng(seed), n = Math.floor(14 * progress);
  g.save(); g.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const t = i / 13, y = cy - ry * 0.9 + t * ry * 1.8 + (r() - 0.5) * ry * 0.15, half = rx * Math.sqrt(Math.max(0, 1 - ((y - cy) / ry) ** 2)) * (1.05 + r() * 0.12);
    g.strokeStyle = `rgba(52,54,60,${0.28 + pressure * 0.45 + r() * 0.1})`; g.lineWidth = ry * (0.28 + r() * 0.12);
    g.beginPath(); g.moveTo(cx - half, y + (r() - 0.5) * 2); g.quadraticCurveTo(cx, y + (r() - 0.5) * ry * 0.25, cx + half, y + (r() - 0.5) * 2); g.stroke();
  }
  // graphite sheen speckle
  for (let i = 0; i < 40 * progress; i++) { g.fillStyle = `rgba(255,255,255,${0.06 + r() * 0.06})`; g.fillRect(cx + (r() - 0.5) * rx * 1.8, cy + (r() - 0.5) * ry * 1.6, 1, 1); }
  g.restore();
}

/** the printed answer form. rows: [{label, sub, options:[…], pick, state:'filled'|'erased'|'open', progress}] */
export function formCanvas({ w = 1024, h = 1400, title = "今日 · 答题卡", rows = [], pressure = 0.8, stamp = "" } = {}) {
  const c = canvas(w, h), g = c.getContext("2d");
  g.drawImage(fibre(), 0, 0, w, h);
  const k = w / 1024;
  g.fillStyle = RED; g.strokeStyle = RED;
  // timing marks down the left edge: the optical reader's clock — a real answer-sheet feature, here the time axis
  for (let i = 0; i < 6; i++) for (let q = 0; q < 4; q++) g.fillRect(28 * k, (226 + i * 172 + q * 16) * k, (q === 1 ? 40 : 30) * k, 7 * k);
  g.font = `600 ${58 * k}px ${FONT}`; g.fillText(title, 96 * k, 100 * k);
  g.font = `${24 * k}px ${FONT}`; g.globalAlpha = 0.85; g.fillText("用 2B 铅笔填涂 · 改动请擦净", 98 * k, 140 * k); g.globalAlpha = 1;
  g.lineWidth = 2 * k; g.strokeRect(84 * k, 152 * k, w - 120 * k, h - 200 * k);
  rows.forEach((R, i) => {
    const y = (250 + i * 172) * k;
    g.fillStyle = RED; g.font = `600 ${34 * k}px ${FONT}`; g.fillText(String(i + 1).padStart(2, "0"), 104 * k, y + 12 * k);
    g.font = `600 ${40 * k}px ${FONT}`; g.fillStyle = "#2b2622"; g.fillText(R.label, 170 * k, y + 12 * k);
    g.font = `${24 * k}px ${FONT}`; g.fillStyle = RED; g.globalAlpha = 0.9; g.fillText(R.sub || "", 170 * k, y + 52 * k); g.globalAlpha = 1;
    (R.options || []).forEach((o, j) => {
      const cx = (560 + j * 136) * k, cy = y;
      g.strokeStyle = RED; g.lineWidth = 2 * k; g.beginPath(); g.ellipse(cx, cy, 46 * k, 22 * k, 0, 0, 7); g.stroke();
      g.fillStyle = RED; g.font = `${22 * k}px ${FONT}`; g.textAlign = "center"; g.fillText(o, cx, cy + 8 * k); g.textAlign = "left";
      if (R.pick === j && R.state !== "open") pencilFill(g, cx, cy, 42 * k, 19 * k, { pressure: R.state === "erased" ? 0.05 : pressure, seed: i * 7 + j, progress: R.progress ?? 1 });
      if (R.pick === j && R.state === "erased") { g.fillStyle = "rgba(245,240,230,.55)"; g.beginPath(); g.ellipse(cx, cy, 50 * k, 26 * k, 0, 0, 7); g.fill(); }
    });
    g.strokeStyle = RED; g.globalAlpha = 0.25; g.lineWidth = 1 * k; g.beginPath(); g.moveTo(100 * k, y + 92 * k); g.lineTo(w - 56 * k, y + 92 * k); g.stroke(); g.globalAlpha = 1;
  });
  return c;
}

/** a sheet mesh that can curl at one corner (lift) and sag slightly */
export function sheetGeometry(w, h, seg = 40) { const g = new THREE.PlaneGeometry(w, h, seg, Math.round(seg * h / w)); g.rotateX(-Math.PI / 2); g.userData.rest = g.attributes.position.array.slice(); g.userData.wh = [w, h]; return g; }
export function curl(geo, lift = 0, corner = [1, -1], sag = 0.004) {
  const p = geo.attributes.position, rest = geo.userData.rest, [w, h] = geo.userData.wh;
  for (let i = 0; i < p.count; i++) {
    const x = rest[i * 3], z = rest[i * 3 + 2];
    // distance from the opposite edge along the diagonal toward the lifted corner
    const u = ((x / w) * corner[0] + (z / h) * -corner[1]) * 0.5 + 0.5, t = Math.max(0, (u - (1 - lift * 1.1)) / 0.55);
    const ang = t * t * lift * 1.6, R = 0.12;
    let y = sag * Math.sin(Math.PI * (x / w + 0.5)) * Math.sin(Math.PI * (z / h + 0.5));
    let dx = 0, dz = 0;
    if (t > 0) { y += R * (1 - Math.cos(ang)) * 0.9; const back = R * (t * 0.55 - Math.sin(ang) * 0.5) * 0.3; dx = -corner[0] * back; dz = corner[1] * back; }
    p.setXYZ(i, x + dx, y, z + dz);
  }
  p.needsUpdate = true; geo.computeVertexNormals();
}
export const paperMat = (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.92, side: THREE.DoubleSide });

const SAMPLE_ROWS = [
  { label: "数学", sub: "第 1–2 节 · 高三(4)班", options: ["已上", "调课", "停课"] },
  { label: "物理实验", sub: "第 3 节 · 实验楼 2F", options: ["已上", "调课", "停课"] },
  { label: "体检回执", sub: "周五前交 · 班主任", options: ["已交", "未交", "不需"] },
  { label: "社团招新", sub: "周四 16:40 · 艺术楼", options: ["去", "不去", "待定"] },
  { label: "语文", sub: "第 5 节", options: ["已上", "调课", "停课"] },
  { label: "晚自习", sub: "19:00 · 本班", options: ["已到", "请假", "—"] },
];

export const sheet = {
  id: "sheet", dir: "C", name: "答题卡", en: "Answer sheet",
  note: "印着答题卡红的表格：左边的定时标记是读卡机的时钟，在这里就是时间轴。每一行是一件事，确认 = 用铅笔把圆涂满；改主意要擦，擦过的地方留一层灰。铅笔是用户唯一拥有的「墨」，红色印刷是系统给出的格子。",
  params: [
    { key: "filled", label: "已填涂", min: 0, max: 6, step: 0.05, value: 3.4 },
    { key: "pressure", label: "笔压", min: 0.2, max: 1, step: 0.01, value: 0.8 },
    { key: "erase", label: "擦掉第 2 行", min: 0, max: 1, step: 1, value: 0 },
    { key: "lift", label: "掀角", min: 0, max: 1, step: 0.01, value: 0.25 },
  ],
  frame: { target: [0, 0, 0.02], dist: 1.6 },
  build() {
    const geo = sheetGeometry(0.62, 0.85), mat = paperMat(null), m = new THREE.Mesh(geo, mat); m.position.y = 0.006;
    const under = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.006, 0.89), new THREE.MeshStandardMaterial({ color: "#c9c0ae", roughness: 0.95 })); under.position.y = 0.003;
    const grp = new THREE.Group(); grp.add(under, m);
    let key = "";
    return {
      object: grp,
      update: (p) => {
        curl(geo, p.lift, [1, -1]);
        const k = [p.filled.toFixed(2), p.pressure, p.erase].join();
        if (k !== key) {
          key = k;
          const rows = SAMPLE_ROWS.map((R, i) => ({ ...R, pick: i === 3 ? 2 : 0, state: i < Math.floor(p.filled) ? "filled" : i < p.filled ? "filled" : "open", progress: i < Math.floor(p.filled) ? 1 : p.filled - i }));
          if (p.erase > 0.5) rows[1] = { ...rows[1], state: "erased" }, rows.splice(1, 1, rows[1]);
          mat.map?.dispose(); mat.map = tex(formCanvas({ rows, pressure: p.pressure })); mat.map.anisotropy = 8; mat.needsUpdate = true;
        }
      },
    };
  },
};

/** one page of the duplicate book; copy>0 renders it as a carbon copy (blue, offset, softer) */
function carbonPage(lines, copy = 0, w = 900, h = 1240, seed = 1) {
  const c = canvas(w, h), g = c.getContext("2d"), r = rng(seed);
  g.drawImage(fibre(), 0, 0, w, h);
  g.strokeStyle = RED; g.globalAlpha = 0.35; g.lineWidth = 1.5; for (let y = 194; y < h - 60; y += 96) { g.beginPath(); g.moveTo(60, y); g.lineTo(w - 50, y); g.stroke(); } g.globalAlpha = 1;
  g.fillStyle = RED; g.font = `600 44px ${FONT}`; g.fillText(copy ? `第 ${copy + 1} 联 · 存根` : "第 1 联 · 原件", 60, 90);
  g.font = `20px ${FONT}`; g.fillText("No. 0412", w - 170, 90);
  lines.forEach((L, i) => {
    const y = 290 + i * 96, ox = copy * (3 + r() * 3), oy = copy * (1 + (r() - 0.5) * 4);
    g.font = `${L.small ? 40 : 54}px "Kaiti SC","STKaiti","KaiTi",${FONT}`;
    if (copy) { g.fillStyle = CARBON; g.globalAlpha = Math.max(0.18, 0.75 - copy * 0.18); g.filter = `blur(${0.6 + copy * 0.35}px)`; } else { g.fillStyle = GRAPHITE; g.globalAlpha = 0.92; g.filter = "none"; }
    g.fillText(L.text, 70 + ox, y - 14 + oy);
    if (L.struck) { g.lineWidth = 3; g.strokeStyle = g.fillStyle; g.beginPath(); g.moveTo(66 + ox, y - 24 + oy); g.lineTo(70 + ox + g.measureText(L.text).width, y - 22 + oy); g.stroke(); }
    g.globalAlpha = 1; g.filter = "none";
  });
  return c;
}
const HISTORY = [
  [{ text: "物理实验 · 周三第 3 节" }, { text: "地点：实验楼 2F", small: true }],
  [{ text: "物理实验 · 周三第 3 节", struck: true }, { text: "改到 周四第 6 节" }, { text: "地点：实验楼 2F", small: true }],
  [{ text: "物理实验 · 周三第 3 节", struck: true }, { text: "改到 周四第 6 节", struck: true }, { text: "改回 周三，第 4 节" }, { text: "地点：实验楼 3F（换教室）", small: true }],
];

export const carbon = {
  id: "carbon", dir: "C", name: "复写本", en: "Duplicate book",
  note: "一式多联的复写本：上面写，下面一联留下蓝色复写。每改一次就翻出新的一页原件，旧的那页变成存根压在下面，越往下越淡、越模糊。历史变更不是一条时间线，而是一叠能掀开看的纸。",
  params: [
    { key: "rev", label: "改动", min: 0, max: 2, step: 1, value: 2 },
    { key: "lift", label: "掀开原件", min: 0, max: 1, step: 0.01, value: 0.55 },
    { key: "spread", label: "错开", min: 0, max: 1, step: 0.01, value: 0.35 },
  ],
  frame: { target: [0, 0.02, 0], dist: 1.55 },
  build() {
    const grp = new THREE.Group(), N = 4, sheets = [];
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.008, 0.82), new THREE.MeshStandardMaterial({ color: "#7d2a2c", roughness: 0.7 })); cover.position.y = 0.004; grp.add(cover);
    for (let i = 0; i < N; i++) { const geo = sheetGeometry(0.56, 0.78, 30), m = new THREE.Mesh(geo, paperMat(null)); grp.add(m); sheets.push(m); }
    let key = "";
    return {
      object: grp,
      update: (p) => {
        const k = p.rev + "";
        if (k !== key) { key = k; sheets.forEach((s, i) => { // i=0 top
          const ver = p.rev - i, lines = ver >= 0 ? HISTORY[ver] : [];
          // the page under the top carries the copy of the page above it, then older copies, fainter
          s.material.map?.dispose(); s.material.map = tex(carbonPage(lines, i, 900, 1240, i + 3)); s.material.needsUpdate = true; s.visible = i <= p.rev + 1;
        }); }
        sheets.forEach((s, i) => { s.position.set(p.spread * i * 0.02, 0.009 + (N - i) * 0.0016, -p.spread * i * 0.03); curl(s.geometry, i === 0 ? p.lift : 0, [1, -1], 0.002); });
      },
    };
  },
};

const DAYS = [["一", "数学 物理 英语"], ["二", "语文 化学 体育"], ["三", "物理实验 · 改"], ["四", "社团招新 16:40"], ["五", "体检回执截止"], ["六", "—"], ["日", "—"]];
function panelCanvas(i, today = 2) {
  const w = 400, h = 900, c = canvas(w, h), g = c.getContext("2d");
  g.drawImage(fibre(), 0, 0, w, h);
  g.fillStyle = RED; g.fillRect(0, 0, w, 10);
  g.font = `600 120px ${FONT}`; g.globalAlpha = i === today ? 1 : 0.55; g.fillText(DAYS[i][0], 40, 170); g.globalAlpha = 1;
  g.font = `22px ${FONT}`; g.fillText(`周${DAYS[i][0]} · 12 月 ${i + 1} 日`, 44, 220);
  g.fillStyle = "#2b2622"; g.font = `30px ${FONT}`; DAYS[i][1].split(" ").forEach((t, j) => g.fillText(t, 44, 320 + j * 60));
  g.strokeStyle = RED; g.globalAlpha = 0.3; for (let y = 280; y < h - 40; y += 60) { g.beginPath(); g.moveTo(30, y); g.lineTo(w - 30, y); g.stroke(); } g.globalAlpha = 1;
  if (i === today) { g.strokeStyle = GRAPHITE; g.lineWidth = 5; g.globalAlpha = 0.8; g.beginPath(); g.ellipse(100, 128, 82, 70, -0.1, 0, 6.6); g.stroke(); g.globalAlpha = 1; }
  return c;
}
export const fold = {
  id: "fold", dir: "C", name: "折页", en: "Accordion week",
  note: "一条折页，一格一天。展开是一周，收起来是一本小册子，只露出今天那一格。日程在网页上是摊开的整条，在手机上是收起的册子——同一张纸，两种折法。",
  params: [
    { key: "fold", label: "收起", min: 0, max: 1, step: 0.01, value: 0.3 },
    { key: "today", label: "今天", min: 0, max: 6, step: 1, value: 2 },
  ],
  frame: { target: [0, 0.1, 0], dist: 2.3 },
  build() {
    const grp = new THREE.Group(), W = 0.2, H = 0.45, panels = [];
    for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.002), [0, 1, 2, 3].map(() => new THREE.MeshStandardMaterial({ color: "#efe7d6", roughness: 0.95 })).concat([paperMat(null), new THREE.MeshStandardMaterial({ map: tex(fibre()), roughness: 0.95 })])); panels.push(m); grp.add(m); }
    let today = -1;
    return {
      object: grp,
      update: (p) => {
        if (p.today !== today) { today = p.today; panels.forEach((m, i) => { m.material[4].map?.dispose(); m.material[4].map = tex(panelCanvas(i, today)); m.material[4].needsUpdate = true; }); }
        // zig-zag: each hinge alternates; fold angle a; chain positions along x
        const a = p.fold * Math.PI * 0.49; let x = 0, z = 0; const pos = [];
        for (let i = 0; i < 7; i++) { const dir = i % 2 ? -1 : 1, ang = dir * a; pos.push([x + Math.cos(ang) * W / 2, z + Math.sin(ang) * W / 2, -ang]); x += Math.cos(ang) * W; z += Math.sin(ang) * W; }
        panels.forEach((m, i) => { m.position.set(pos[i][0] - x / 2, H / 2 + 0.002, pos[i][1] - z / 2); m.rotation.set(0, pos[i][2], 0); });
      },
    };
  },
};
