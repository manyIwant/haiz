// @ts-nocheck
// HAIZ POST · 制版：可组合的原创美术资产 → 一张“版”
// 版由五个灰度图层组成：tone（主墨/挡光）、height（起伏）、spot（套色/烫金）、field（第三墨/底纹）、solid（线稿：框、字、扭索纹）。
// 同一张版交给不同媒介（雕版 / 孔版 / 压印 / 蓝晒），得到完全不同的邮票。
import { W, H } from "./media";
import { digitPath } from "./digits";

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function hashStr(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const TAU = Math.PI * 2;
const FONT = (w, s) => `${w} ${s}px "Noto Sans SC", "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Microsoft YaHei", sans-serif`;

// 真实数据：月相（0 新月 → 0.5 满月）
export function moonPhase(date) { const syn = 29.530588853, ref = Date.UTC(2000, 0, 6, 18, 14); const d = (new Date(date).getTime() - ref) / 864e5; return (((d % syn) + syn) % syn) / syn; }

export const LAYERS = ["tone", "height", "spot", "field", "solid"];
export function makeLayers(scale = 2) {
  const L = {};
  for (const k of LAYERS) { const c = document.createElement("canvas"); c.width = W * scale; c.height = H * scale; const g = c.getContext("2d", { willReadFrequently: true }); g.scale(scale, scale); g.fillStyle = "#fff"; g.strokeStyle = "#fff"; g.lineCap = "round"; g.lineJoin = "round"; g.globalCompositeOperation = "lighter"; L[k] = g; }
  L.scale = scale; return L;
}
// 在多个图层上同时画（值 = 不透明度）
function on(L, layers, fn) { for (const [k, v] of Object.entries(layers)) { if (!v) continue; const g = L[k]; g.save(); g.globalAlpha = v; fn(g); g.restore(); } }
// 由形状生成起伏：多级模糊叠加，像软材料被压出的圆润隆起
function relief(L, pathFn, amt = 1, radii = [1.5, 4, 10]) {
  const c = document.createElement("canvas"); c.width = W * L.scale; c.height = H * L.scale; const g = c.getContext("2d"); g.scale(L.scale, L.scale); g.fillStyle = "#fff"; pathFn(g);
  const h = L.height; h.save(); h.setTransform(1, 0, 0, 1, 0, 0);
  const ws = [0.45, 0.35, 0.2];
  radii.forEach((r, i) => { h.filter = `blur(${r * L.scale}px)`; h.globalAlpha = amt * ws[i]; h.drawImage(c, 0, 0); });
  h.filter = "none"; h.restore();
}

// ───────── 色板：每个系列自己的油墨 ─────────
export const INKSETS = {
  intaglio: [
    { name: "港蓝", paper: "#efe9dc", ink1: "#18263a", ink2: "#d9824a" },
    { name: "青玉", paper: "#ecebe1", ink1: "#173a36", ink2: "#d6a24a" },
    { name: "暮紫", paper: "#efe8e4", ink1: "#2b2142", ink2: "#e0846a" },
    { name: "赭墨", paper: "#f1e8d8", ink1: "#4a2a1a", ink2: "#4f8fa0" },
    { name: "朱", paper: "#f3ece0", ink1: "#b8341f", ink2: "#2c4a6b" },
    { name: "夜", paper: "#17191c", ink1: "#e9e1cc", ink2: "#d79a49", dark: true },
  ],
  riso: [ // 近似孔版油墨（示意值）
    { name: "荧光粉 · 蓝 · 黄", paper: "#f4f0e6", ink1: "#0078bf", ink2: "#ff48b0", ink3: "#ffe800" },
    { name: "青 · 橙 · 联邦蓝", paper: "#f2eee4", ink1: "#3d5588", ink2: "#ff6c2f", ink3: "#00838a" },
    { name: "绿 · 红 · 黄", paper: "#f5f1e7", ink1: "#00a95c", ink2: "#ff665e", ink3: "#ffe800" },
    { name: "紫 · 粉 · 薄荷", paper: "#f3efe6", ink1: "#765ba7", ink2: "#ff48b0", ink3: "#82d8d5" },
  ],
  emboss: [
    { name: "盲压 · 象牙", paper: "#f2ede1", ink1: "#2b2a28", ink2: "#c9a24a" },
    { name: "烫金 · 墨绿纸", paper: "#1f3b33", ink1: "#e8dfc8", ink2: "#d8b25a" },
    { name: "盲压 · 灰蓝纸", paper: "#9fb0bd", ink1: "#2b2a28", ink2: "#e9e4d8" },
    { name: "烫金 · 绯纸", paper: "#8e2d2a", ink1: "#f2e6cf", ink2: "#e2bd68" },
  ],
  cyanotype: [
    { name: "普鲁士蓝 · 水彩纸", paper: "#f3f0e8", ink1: "#123a7a", ink2: "#123a7a" },
    { name: "普鲁士蓝 · 旧纸", paper: "#ece3cf", ink1: "#123a7a", ink2: "#123a7a" },
  ],
};

// ───────── 图案资产 ─────────
// 每个图案在单位方框 [-1,1]² 中定义，draw(L, x, y, s, r, o) 把它画到 (x,y) 中心、半宽 s 处。
// role：tone 主墨 · spot 套色 · field 第三墨。
const P2 = (f) => { const p = new Path2D(); f(p); return p; };
function tf(g, x, y, s, rot = 0) { g.translate(x, y); g.rotate(rot); g.scale(s, s); }

export const MOTIFS = {
  sun: { name: "日", draw(L, x, y, s, r) {
    on(L, { spot: 0.95 }, (g) => { tf(g, x, y, s); g.beginPath(); g.arc(0, 0, 0.5, 0, TAU); g.fill(); });
    on(L, { spot: 0.35, field: 0.5 }, (g) => { tf(g, x, y, s); const n = 18 + Math.floor(r() * 10); for (let i = 0; i < n; i++) { const a = i / n * TAU; g.beginPath(); g.moveTo(Math.cos(a) * 0.62, Math.sin(a) * 0.62); g.lineTo(Math.cos(a + 0.06) * 1, Math.sin(a + 0.06) * 1); g.lineTo(Math.cos(a - 0.06) * 1, Math.sin(a - 0.06) * 1); g.fill(); } });
    relief(L, (g) => { tf(g, x, y, s); g.beginPath(); g.arc(0, 0, 0.5, 0, TAU); g.fill(); }, 0.7);
  } },
  moon: { name: "月（真实月相）", real: true, draw(L, x, y, s, r, o) {
    const ph = o.phase ?? 0.5; const la = ph * TAU; const lx = Math.sin(la), lz = -Math.cos(la);
    // 逐像素画明暗：暗部 = 主墨
    const N = 80; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N * 2 - 1, v = (j + 0.5) / N * 2 - 1; const rr = u * u + v * v; if (rr > 1) continue;
      const z = Math.sqrt(1 - rr); const lit = Math.max(0, u * lx + z * -lz * -1 * 1); const crater = (Math.sin(u * 13 + 1) * Math.sin(v * 11 + 2) > 0.55) ? 0.12 : 0;
      on(L, { tone: Math.min(1, 0.15 + 0.8 * (1 - lit) + crater), spot: lit * 0.6 }, (g) => { g.fillRect(x + u * s - s / N, y + v * s - s / N, 2 * s / N + 0.3, 2 * s / N + 0.3); });
    }
    relief(L, (g) => { tf(g, x, y, s); g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill(); }, 0.9, [3, 8, 16]);
  } },
  leaf: { name: "叶", draw(L, x, y, s, r) {
    const rot = (r() - 0.5) * 0.8; const shape = P2((p) => { p.moveTo(0, -1); p.bezierCurveTo(0.75, -0.55, 0.62, 0.45, 0, 0.92); p.bezierCurveTo(-0.62, 0.45, -0.75, -0.55, 0, -1); });
    on(L, { tone: 0.62, field: 0.8 }, (g) => { tf(g, x, y, s, rot); g.fill(shape); });
    on(L, { spot: 0.5 }, (g) => { tf(g, x, y, s, rot); g.globalAlpha *= 1; g.beginPath(); g.ellipse(0.12, 0.1, 0.35, 0.5, 0.3, 0, TAU); g.fill(); });
    on(L, { solid: 0.9 }, (g) => { tf(g, x, y, s, rot); g.lineWidth = 1.4 / s; g.beginPath(); g.moveTo(0, -0.95); g.lineTo(0, 1.15); g.stroke(); g.lineWidth = 0.8 / s; for (let k = 1; k < 9; k++) { const t = -0.85 + k * 0.2; const w = Math.sin((t + 1) / 1.95 * Math.PI) * 0.55; g.beginPath(); g.moveTo(0, t); g.quadraticCurveTo(w * 0.5, t - 0.08, w, t - 0.22); g.moveTo(0, t); g.quadraticCurveTo(-w * 0.5, t - 0.08, -w, t - 0.22); g.stroke(); } });
    relief(L, (g) => { tf(g, x, y, s, rot); g.fill(shape); }, 0.8);
  } },
  banyan: { name: "榕树", draw(L, x, y, s, r) {
    const blobs = Array.from({ length: 14 }, () => [(r() - 0.5) * 1.6, -0.35 - r() * 0.6, 0.22 + r() * 0.25]);
    on(L, { tone: 0.75, field: 0.9 }, (g) => { tf(g, x, y, s); for (const [bx, by, br] of blobs) { g.beginPath(); g.arc(bx, by, br, 0, TAU); g.fill(); } });
    on(L, { tone: 0.95 }, (g) => { tf(g, x, y, s); g.beginPath(); g.moveTo(-0.12, 1); g.bezierCurveTo(-0.1, 0.4, -0.06, 0.1, -0.02, -0.3); g.lineTo(0.06, -0.3); g.bezierCurveTo(0.1, 0.1, 0.14, 0.4, 0.16, 1); g.fill(); });
    on(L, { solid: 0.85 }, (g) => { tf(g, x, y, s); g.lineWidth = 0.7 / s; for (let i = 0; i < 22; i++) { const ax = (r() - 0.5) * 1.5, ay = -0.2 - r() * 0.2; g.beginPath(); g.moveTo(ax, ay); g.bezierCurveTo(ax + (r() - 0.5) * 0.1, ay + 0.4, ax + (r() - 0.5) * 0.1, ay + 0.8, ax + (r() - 0.5) * 0.15, 1); g.stroke(); } });
    relief(L, (g) => { tf(g, x, y, s); for (const [bx, by, br] of blobs) { g.beginPath(); g.arc(bx, by, br, 0, TAU); g.fill(); } }, 0.8);
  } },
  palm: { name: "椰树", draw(L, x, y, s, r) {
    on(L, { tone: 0.95, field: 0.6 }, (g) => { tf(g, x, y, s); g.lineWidth = 0.09; g.beginPath(); g.moveTo(-0.1, 1); g.quadraticCurveTo(0.05, 0.1, 0.25, -0.55); g.stroke();
      for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * 0.5 + (r() - 0.5) * 0.2; g.save(); g.translate(0.25, -0.55); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(0.35, -0.12, 0.75, 0.18); g.quadraticCurveTo(0.35, 0.02, 0, 0); g.fill(); g.restore(); } });
    on(L, { spot: 0.8 }, (g) => { tf(g, x, y, s); for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(0.2 + i * 0.07, -0.47, 0.06, 0, TAU); g.fill(); } });
  } },
  pendulum: { name: "单摆", draw(L, x, y, s, r) {
    const n = 5 + Math.floor(r() * 3); const amp = 0.7;
    on(L, { solid: 0.95 }, (g) => { tf(g, x, y, s); g.lineWidth = 2 / s; g.beginPath(); g.moveTo(-0.6, -1); g.lineTo(0.6, -1); g.stroke(); g.lineWidth = 0.6 / s; for (let i = 0; i < n; i++) { const a = -amp + 2 * amp * i / (n - 1); g.globalAlpha = 0.3 + 0.7 * (i === n - 1 ? 1 : i / n); g.beginPath(); g.moveTo(0, -1); g.lineTo(Math.sin(a) * 1.6, -1 + Math.cos(a) * 1.6); g.stroke(); } });
    for (let i = 0; i < n; i++) { const a = -amp + 2 * amp * i / (n - 1); const bx = Math.sin(a) * 1.6, by = -1 + Math.cos(a) * 1.6; on(L, { tone: 0.35 + 0.6 * i / (n - 1), spot: i === n - 1 ? 0.9 : 0 }, (g) => { tf(g, x, y, s); g.beginPath(); g.arc(bx, by, 0.11, 0, TAU); g.fill(); }); relief(L, (g) => { tf(g, x, y, s); g.beginPath(); g.arc(bx, by, 0.11, 0, TAU); g.fill(); }, 0.8, [1, 3, 6]); }
  } },
  flask: { name: "烧瓶", draw(L, x, y, s, r) {
    const fl = P2((p) => { p.moveTo(-0.16, -1); p.lineTo(-0.16, -0.25); p.lineTo(-0.75, 0.9); p.lineTo(0.75, 0.9); p.lineTo(0.16, -0.25); p.lineTo(0.16, -1); p.closePath(); });
    const lv = 0.25 + r() * 0.3;
    on(L, { spot: 0.85, field: 0.85 }, (g) => { tf(g, x, y, s); g.save(); g.clip(fl); g.fillRect(-1, lv, 2, 1); g.restore(); });
    on(L, { tone: 0.25 }, (g) => { tf(g, x, y, s); g.save(); g.clip(fl); g.fillRect(-1, lv, 2, 1); g.restore(); for (let i = 0; i < 9; i++) { g.beginPath(); g.arc((r() - 0.5) * 0.8, lv + 0.1 + r() * 0.5, 0.02 + r() * 0.05, 0, TAU); g.globalCompositeOperation = "destination-out"; g.fill(); g.globalCompositeOperation = "lighter"; } });
    on(L, { solid: 1 }, (g) => { tf(g, x, y, s); g.lineWidth = 2 / s; g.stroke(fl); g.lineWidth = 3 / s; g.beginPath(); g.moveTo(-0.24, -1); g.lineTo(0.24, -1); g.stroke(); });
    relief(L, (g) => { tf(g, x, y, s); g.fill(fl); }, 0.5);
  } },
  plane: { name: "纸飞机", draw(L, x, y, s, r) {
    const rot = -0.35 + (r() - 0.5) * 0.3;
    on(L, { tone: 0.15, field: 0.7 }, (g) => { tf(g, x, y, s, rot); g.beginPath(); g.moveTo(-0.9, 0); g.lineTo(0.9, -0.05); g.lineTo(-0.3, 0.45); g.closePath(); g.fill(); });
    on(L, { tone: 0.55, spot: 0.7 }, (g) => { tf(g, x, y, s, rot); g.beginPath(); g.moveTo(-0.3, 0.45); g.lineTo(0.9, -0.05); g.lineTo(-0.15, 0.15); g.closePath(); g.fill(); });
    on(L, { solid: 0.9 }, (g) => { tf(g, x, y, s, rot); g.lineWidth = 1 / s; g.beginPath(); g.moveTo(-0.9, 0); g.lineTo(0.9, -0.05); g.lineTo(-0.3, 0.45); g.closePath(); g.moveTo(0.9, -0.05); g.lineTo(-0.15, 0.15); g.stroke(); g.setLineDash([0.06, 0.06]); g.beginPath(); g.moveTo(-1, 0.1); g.bezierCurveTo(-1.4, 0.3, -1.6, 0.7, -2.2, 0.6); g.stroke(); });
    relief(L, (g) => { tf(g, x, y, s, rot); g.beginPath(); g.moveTo(-0.9, 0); g.lineTo(0.9, -0.05); g.lineTo(-0.3, 0.45); g.closePath(); g.fill(); }, 0.6, [1, 2.5, 5]);
  } },
  bell: { name: "下课铃", draw(L, x, y, s, r) {
    const b = P2((p) => { p.moveTo(-0.62, 0.55); p.bezierCurveTo(-0.55, 0.1, -0.5, -0.55, 0, -0.62); p.bezierCurveTo(0.5, -0.55, 0.55, 0.1, 0.62, 0.55); p.lineTo(0.75, 0.68); p.lineTo(-0.75, 0.68); p.closePath(); });
    on(L, { tone: 0.6, spot: 0.6 }, (g) => { tf(g, x, y, s); g.fill(b); });
    on(L, { tone: 0.4 }, (g) => { tf(g, x, y, s); g.beginPath(); g.ellipse(-0.2, -0.05, 0.12, 0.42, 0.15, 0, TAU); g.globalCompositeOperation = "destination-out"; g.fill(); });
    on(L, { solid: 0.95 }, (g) => { tf(g, x, y, s); g.lineWidth = 1.3 / s; g.stroke(b); g.beginPath(); g.arc(0, 0.8, 0.11, 0, TAU); g.fill(); g.beginPath(); g.arc(0, -0.72, 0.1, 0, TAU); g.stroke(); for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(0, 0, 0.95 + k * 0.17, -0.5, 0.3); g.stroke(); g.beginPath(); g.arc(0, 0, 0.95 + k * 0.17, Math.PI - 0.3, Math.PI + 0.5); g.stroke(); } });
    relief(L, (g) => { tf(g, x, y, s); g.fill(b); }, 0.9);
  } },
  waves: { name: "干涉", draw(L, x, y, s, r) {
    const d = 0.25 + r() * 0.2; const N = 70;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i + 0.5) / N * 2 - 1, v = (j + 0.5) / N * 2 - 1; const a = Math.hypot(u - d, v + 0.8), b = Math.hypot(u + d, v + 0.8); const f = Math.cos((a - b) * 14) * Math.cos((a + b) * 16); const val = 0.5 + 0.5 * f;
      on(L, { tone: val * 0.8, field: val > 0.75 ? 0.8 : 0, spot: val > 0.92 ? 0.8 : 0 }, (g) => g.fillRect(x + u * s - s / N, y + v * s - s / N, 2 * s / N + 0.3, 2 * s / N + 0.3)); }
    on(L, { height: 0.5 }, (g) => { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i + 0.5) / N * 2 - 1, v = (j + 0.5) / N * 2 - 1; const a = Math.hypot(u - d, v + 0.8), b = Math.hypot(u + d, v + 0.8); g.globalAlpha = 0.25 + 0.25 * Math.cos((a + b) * 16); g.fillRect(x + u * s - s / N, y + v * s - s / N, 2 * s / N + 0.3, 2 * s / N + 0.3); } });
  } },
  typhoon: { name: "台风眼", draw(L, x, y, s, r) {
    const tw = 2.2 + r(); const N = 80;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i + 0.5) / N * 2 - 1, v = (j + 0.5) / N * 2 - 1; const rr = Math.hypot(u, v); if (rr > 1.05) continue; const th = Math.atan2(v, u); const f = Math.cos(th * 2 + Math.log(rr + 0.03) * tw * 2.4); const val = (0.5 + 0.4 * f) * Math.min(1, rr / 0.12) * (1 - Math.max(0, rr - 0.8) * 3);
      on(L, { tone: Math.max(0, val), field: val > 0.55 ? 0.9 : 0, spot: rr < 0.1 ? 0.9 : 0, height: 0.4 * Math.max(0, f) * (1 - rr) }, (g) => g.fillRect(x + u * s - s / N, y + v * s - s / N, 2 * s / N + 0.3, 2 * s / N + 0.3)); }
  } },
  lamp: { name: "台灯", draw(L, x, y, s, r) {
    on(L, { spot: 0.55, field: 0.6 }, (g) => { tf(g, x, y, s); g.beginPath(); g.moveTo(0.15, -0.35); g.lineTo(-0.75, 0.85); g.lineTo(0.75, 0.85); g.closePath(); g.fill(); });
    on(L, { solid: 1, tone: 0.9 }, (g) => { tf(g, x, y, s); g.lineWidth = 3 / s; g.beginPath(); g.moveTo(0.7, 0.88); g.lineTo(0.55, -0.6); g.lineTo(0.2, -0.45); g.stroke(); g.beginPath(); g.ellipse(0.15, -0.38, 0.2, 0.1, -0.3, 0, TAU); g.fill(); g.fillRect(0.45, 0.85, 0.45, 0.06); });
    relief(L, (g) => { tf(g, x, y, s); g.beginPath(); g.ellipse(0.15, -0.38, 0.2, 0.1, -0.3, 0, TAU); g.fill(); }, 0.8);
  } },
  key: { name: "宿舍钥匙", draw(L, x, y, s, r) {
    const rot = 0.5 + (r() - 0.5) * 0.4;
    const k = P2((p) => { p.arc(0, -0.6, 0.35, 0, TAU); p.moveTo(0.08, -0.27); p.lineTo(0.08, 0.95); p.lineTo(0.3, 0.95); p.lineTo(0.3, 0.8); p.lineTo(0.18, 0.8); p.lineTo(0.18, 0.66); p.lineTo(0.3, 0.66); p.lineTo(0.3, 0.52); p.lineTo(0.08, 0.52); p.lineTo(-0.08, 0.52); p.lineTo(-0.08, -0.27); p.closePath(); });
    on(L, { tone: 0.95, spot: 0.5 }, (g) => { tf(g, x, y, s, rot); g.fill(k, "nonzero"); g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(0, -0.6, 0.15, 0, TAU); g.fill(); });
    relief(L, (g) => { tf(g, x, y, s, rot); g.fill(k); g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(0, -0.6, 0.15, 0, TAU); g.fill(); }, 1, [1, 2.5, 6]);
  } },
  ticket: { name: "返校车票", draw(L, x, y, s, r) {
    const rot = -0.2 + (r() - 0.5) * 0.3;
    on(L, { tone: 0.55, field: 0.7 }, (g) => { tf(g, x, y, s, rot); g.fillRect(-0.9, -0.45, 1.8, 0.9); g.globalCompositeOperation = "destination-out"; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(0.45, -0.4 + i * 0.1, 0.025, 0, TAU); g.fill(); } g.beginPath(); g.arc(-0.9, 0, 0.12, 0, TAU); g.arc(0.9, 0, 0.12, 0, TAU); g.fill(); });
    on(L, { spot: 0.8 }, (g) => { tf(g, x, y, s, rot); g.fillRect(-0.8, -0.35, 0.18, 0.7); });
    on(L, { solid: 0.9 }, (g) => { tf(g, x, y, s, rot); g.lineWidth = 0.8 / s; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-0.5, -0.25 + i * 0.15); g.lineTo(0.3 - (i === 3 ? 0.3 : 0), -0.25 + i * 0.15); g.stroke(); } });
    relief(L, (g) => { tf(g, x, y, s, rot); g.fillRect(-0.9, -0.45, 1.8, 0.9); }, 0.4, [0.8, 2, 4]);
  } },
  star: { name: "星", draw(L, x, y, s, r) {
    const n = 5; const st = P2((p) => { for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? 0.42 : 1; i ? p.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : p.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } p.closePath(); });
    on(L, { spot: 0.9, tone: 0.3 }, (g) => { tf(g, x, y, s); g.fill(st); });
    relief(L, (g) => { tf(g, x, y, s); g.fill(st); }, 0.9, [1, 3, 7]);
  } },
};

// ───────── 背景 ─────────
export const GROUNDS = {
  plain: { name: "素", draw() {} },
  sky: { name: "天光", draw(L, R, r) { on(L, { tone: 1 }, (g) => { const lg = g.createLinearGradient(0, R.y, 0, R.y + R.h); lg.addColorStop(0, "rgba(255,255,255,.55)"); lg.addColorStop(0.62, "rgba(255,255,255,.08)"); lg.addColorStop(1, "rgba(255,255,255,.3)"); g.fillStyle = lg; g.fillRect(R.x, R.y, R.w, R.h); }); } },
  sea: { name: "海", draw(L, R, r) { const hz = R.y + R.h * (0.55 + r() * 0.1);
    on(L, { tone: 1 }, (g) => { const lg = g.createLinearGradient(0, R.y, 0, hz); lg.addColorStop(0, "rgba(255,255,255,.5)"); lg.addColorStop(1, "rgba(255,255,255,.05)"); g.fillStyle = lg; g.fillRect(R.x, R.y, R.w, hz - R.y); });
    const ph = r() * 9;
    for (let y = hz; y < R.y + R.h; y += 2) for (let x = R.x; x < R.x + R.w; x += 2) { const k = (y - hz) / (R.y + R.h - hz); const w = Math.sin(x * (0.16 - k * 0.08) + Math.sin(x * 0.03 + ph) * 2.4 + y * 0.7) * (0.4 + k * 0.6);
      on(L, { tone: 0.38 + 0.4 * k + 0.16 * w, field: 0.85, height: 0.3 + 0.3 * w }, (g) => g.fillRect(x, y, 2.05, 2.05)); }
    on(L, { spot: 0.6 }, (g) => { for (let i = 0; i < 26; i++) { const yy = hz + 3 + i * (R.y + R.h - hz) / 28; const w = (1 - i / 30) * R.w * 0.12 * (0.4 + r()); g.fillRect(R.x + R.w * 0.5 - w / 2 + (r() - 0.5) * 6, yy, w, 1.4); } });
    return { horizon: hz }; } },
  hills: { name: "等高线", draw(L, R, r) { const N = 60; const o = [r() * 10, r() * 10];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = i / N, v = j / N; const h = 0.5 + 0.25 * Math.sin(u * 5 + o[0]) * Math.cos(v * 4 + o[1]) + 0.2 * Math.sin((u + v) * 9 + o[0]) * 0.6 + v * 0.2; const band = (h * 9) % 1;
      on(L, { height: h * 0.6, tone: band < 0.18 ? 0.7 : 0.18, field: band < 0.5 ? 0.6 : 0.2 }, (g) => g.fillRect(R.x + u * R.w, R.y + v * R.h, R.w / N + 0.3, R.h / N + 0.3)); } } },
  rays: { name: "放射", draw(L, R, r) { const cx = R.x + R.w / 2, cy = R.y + R.h * (0.35 + r() * 0.2); const n = 28 + Math.floor(r() * 16);
    on(L, { tone: 0.32, field: 0.6 }, (g) => { for (let i = 0; i < n; i++) { if (i % 2) continue; const a = i / n * TAU, b = (i + 1) / n * TAU; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 600, cy + Math.sin(a) * 600); g.lineTo(cx + Math.cos(b) * 600, cy + Math.sin(b) * 600); g.closePath(); g.fill(); } }); return { cx, cy }; } },
  night: { name: "夜空", draw(L, R, r) { on(L, { tone: 0.82, field: 0.9 }, (g) => g.fillRect(R.x, R.y, R.w, R.h)); on(L, { tone: 1, field: 1 }, (g) => { g.globalCompositeOperation = "destination-out"; for (let i = 0; i < 70; i++) { g.beginPath(); g.arc(R.x + r() * R.w, R.y + r() * R.h, 0.4 + r() * 1.2, 0, TAU); g.fill(); } }); on(L, { spot: 0.9 }, (g) => { for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(R.x + r() * R.w, R.y + r() * R.h * 0.7, 0.8 + r() * 1.2, 0, TAU); g.fill(); } }); } },
  grid: { name: "作业纸", draw(L, R, r) { on(L, { solid: 0.35, field: 0.5 }, (g) => { g.lineWidth = 0.5; for (let x = R.x + 6; x < R.x + R.w; x += 9) { g.beginPath(); g.moveTo(x, R.y); g.lineTo(x, R.y + R.h); g.stroke(); } for (let y = R.y + 6; y < R.y + R.h; y += 9) { g.beginPath(); g.moveTo(R.x, y); g.lineTo(R.x + R.w, y); g.stroke(); } }); on(L, { spot: 0.7 }, (g) => { g.fillRect(R.x + 18, R.y, 1.2, R.h); }); } },
  lathe: { name: "车花底纹", draw(L, R, r) { // 安全底纹：密集的正弦波
    const k = 0.05 + r() * 0.05, a = 2 + r() * 3; on(L, { solid: 0.55 }, (g) => { g.lineWidth = 0.45; for (let y = R.y - 10; y < R.y + R.h + 10; y += 3.2) { g.beginPath(); for (let x = R.x; x <= R.x + R.w; x += 1.5) { const yy = y + a * Math.sin(x * k + y * 0.08) + a * 0.5 * Math.sin(x * k * 2.3 - y * 0.05); x === R.x ? g.moveTo(x, yy) : g.lineTo(x, yy); } g.stroke(); } }); } },
};

// ───────── 扭索纹（复刻实验 R2 的成果）─────────
// 一组相位错开的正弦带缠绕成网，参数全由种子与寄出时刻决定
export function guillocheBand(g, path, { n = 14, amp = 3.2, waves = 60, width = 0.45, phase = 0 } = {}) {
  // path: (t∈[0,1)) → [x, y, nx, ny]
  g.lineWidth = width;
  for (let k = 0; k < n; k++) { const ph = phase + k / n * TAU; g.beginPath(); const M = 900; for (let i = 0; i <= M; i++) { const t = i / M; const [x, y, nx, ny] = path(t); const d = amp * Math.sin(t * waves * TAU + ph) + amp * 0.35 * Math.sin(t * waves * 3 * TAU - ph * 2); i ? g.lineTo(x + nx * d, y + ny * d) : g.moveTo(x + nx * d, y + ny * d); } g.stroke(); }
}
const rectPath = (x, y, w, h) => (t) => { const P = 2 * (w + h); let d = t * P; if (d < w) return [x + d, y, 0, -1]; d -= w; if (d < h) return [x + w, y + d, 1, 0]; d -= h; if (d < w) return [x + w - d, y + h, 0, 1]; d -= w; return [x, y + h - d, -1, 0]; };
const ovalPath = (cx, cy, rx, ry) => (t) => { const a = t * TAU - Math.PI / 2; const x = cx + rx * Math.cos(a), y = cy + ry * Math.sin(a); const nx = Math.cos(a) / rx, ny = Math.sin(a) / ry; const l = Math.hypot(nx, ny); return [x, y, nx / l, ny / l]; };
export function rosette(g, cx, cy, R, { n = 24, k = 9, depth = 0.22, width = 0.45, phase = 0 } = {}) {
  // 花边环：n 股同频的正弦在一条环带里交织（像车花机刻出的花环），再叠一个三倍频的细波
  g.lineWidth = width; const r0 = R * (1 - depth / 2), A = R * depth / 2;
  for (let j = 0; j < n; j++) { const ph = phase + (j / n) * Math.PI * 2; g.beginPath(); for (let i = 0; i <= 1440; i++) { const a = (i / 1440) * Math.PI * 2; const r = r0 + A * Math.sin(k * a + ph) * (0.78 + 0.22 * Math.cos(3 * k * a - 2 * ph)); const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
}

// ───────── 用时数字（与「下文」同一套笔画逻辑的简化版）─────────
const SEG = { 0: "M0,0 L1,0 L1,2 L0,2 Z", 1: "M.5,0 L.5,2", 2: "M0,0 L1,0 L1,1 L0,1 L0,2 L1,2", 3: "M0,0 L1,0 L1,2 L0,2 M0,1 L1,1", 4: "M0,0 L0,1 L1,1 M1,0 L1,2", 5: "M1,0 L0,0 L0,1 L1,1 L1,2 L0,2", 6: "M1,0 L0,0 L0,2 L1,2 L1,1 L0,1", 7: "M0,0 L1,0 L.4,2", 8: "M0,0 L1,0 L1,2 L0,2 Z M0,1 L1,1", 9: "M1,1 L0,1 L0,0 L1,0 L1,2 L0,2" };
function numerals(g, str, x, y, h, lw) { g.save(); g.translate(x, y); g.lineWidth = lw; g.lineJoin = "bevel"; g.lineCap = "round"; for (let i = 0; i < str.length; i++) g.stroke(new Path2D(digitPath(str[i], str[i], 1, { x: i * h * 0.62, y: 0, s: h }))); g.restore(); }
export const fmt = (iso) => { const d = new Date(new Date(iso).getTime() + 8 * 3600e3); return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")}`; };

// ───────── 版式 ─────────
// 每个版式决定：画心形状、背景、主图位置、框与文字。
export const LAYOUTS = {
  vignette: { name: "椭圆肖像框（古典）" },
  horizon: { name: "地平线" },
  emblem: { name: "徽章" },
  glyph: { name: "一个字" },
  pattern: { name: "满版图案" },
  bleed: { name: "出血" },
};

function text(L, s, x, y, { w = 600, size = 9, align = "left", layers = { solid: 1 } } = {}) { on(L, layers, (g) => { g.globalCompositeOperation = "source-over"; g.font = FONT(w, size); g.textAlign = align; g.textBaseline = "alphabetic"; g.fillText(s, x, y); }); }

// 主函数：spec → 图层
export function drawPlate(spec, L = makeLayers()) {
  const r = rng(spec.seed); const M = MOTIFS; const lay = spec.layout;
  const value = String(spec.days ?? (1 + (spec.seed % 30)));
  const unit = spec.days ? "天" : "号";
  const phase = spec.send ? moonPhase(spec.send) : 0.5;
  const motifs = spec.motifs || ["sun"];
  const tsPhase = spec.send ? (new Date(spec.send).getUTCMinutes() / 60) * TAU : r() * TAU; // 扭索纹相位来自寄出时刻
  const big = (k, x, y, s) => (M[k] || M.sun).draw(L, x, y, s, rng(spec.seed + hashStr(k)), { phase });
  const R = { x: 24, y: 28, w: W - 48, h: H - 96 };
  if (lay === "vignette") {
    // 外框：车花底纹 + 扭索带 + 角上的面值
    GROUNDS.lathe.draw(L, { x: 14, y: 14, w: W - 28, h: H - 28 }, r);
    on(L, { solid: 1 }, (g) => { g.globalCompositeOperation = "destination-out"; g.beginPath(); g.ellipse(W / 2, H * 0.47, 104, 128, 0, 0, TAU); g.fill(); g.fillRect(30, H - 70, W - 60, 40); });
    on(L, { solid: 1 }, (g) => { g.globalCompositeOperation = "source-over"; guillocheBand(g, ovalPath(W / 2, H * 0.47, 112, 136), { n: 12, amp: 4.2, waves: 46, phase: tsPhase, width: 0.5 }); g.lineWidth = 1.4; g.beginPath(); g.ellipse(W / 2, H * 0.47, 104, 128, 0, 0, TAU); g.stroke(); g.lineWidth = 0.6; g.beginPath(); g.ellipse(W / 2, H * 0.47, 120, 144, 0, 0, TAU); g.stroke(); g.lineWidth = 1.2; g.strokeRect(10, 10, W - 20, H - 20); });
    // 椭圆里：背景 + 主图
    const clip = (fn) => { for (const k of LAYERS) { L[k].save(); L[k].beginPath(); L[k].ellipse(W / 2, H * 0.47, 104, 128, 0, 0, TAU); L[k].clip(); } fn(); for (const k of LAYERS) L[k].restore(); };
    clip(() => { const g0 = GROUNDS[spec.ground || "sky"] || GROUNDS.sky; g0.draw(L, { x: W / 2 - 104, y: H * 0.47 - 128, w: 208, h: 256 }, r); big(motifs[0], W / 2, H * 0.47 + 6, 74); if (motifs[1]) big(motifs[1], W / 2 + 52, H * 0.47 - 60, 26); });
    // 角上的面值（圆形徽）
    for (const [cx, cy] of [[38, 40], [W - 38, 40]]) on(L, { solid: 1 }, (g) => { g.globalCompositeOperation = "source-over"; g.fillStyle = "#fff"; rosette(g, cx, cy, 21, { n: 10, k: 7, depth: 0.18, width: 0.4, phase: tsPhase }); g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(cx, cy, 13, 0, TAU); g.fill(); g.globalCompositeOperation = "source-over"; g.font = FONT(700, value.length > 2 ? 10 : 14); g.textAlign = "center"; g.fillText(value, cx, cy + 5); });
    text(L, "HAIZ POST", W / 2, 34, { w: 700, size: 11, align: "center" });
    text(L, spec.title || "", W / 2, H - 50, { w: 700, size: 13, align: "center" });
    text(L, (spec.send ? "实 " + fmt(spec.send) : spec.series || "") + "　" + value + " " + unit, W / 2, H - 34, { w: 400, size: 8, align: "center" });
  } else if (lay === "horizon" || lay === "bleed") {
    const RR = lay === "bleed" ? { x: 12, y: 12, w: W - 24, h: H - 24 } : R;
    const clip = (fn) => { for (const k of LAYERS) { L[k].save(); L[k].beginPath(); L[k].rect(RR.x, RR.y, RR.w, RR.h); L[k].clip(); } fn(); for (const k of LAYERS) L[k].restore(); };
    clip(() => { const info = (GROUNDS[spec.ground || "sea"] || GROUNDS.sea).draw(L, RR, r) || {}; const hz = info.horizon ?? RR.y + RR.h * 0.62; big(motifs[0], RR.x + RR.w * (0.35 + r() * 0.3), hz - RR.h * 0.2, RR.w * 0.2); if (motifs[1]) big(motifs[1], RR.x + RR.w * 0.78, hz - RR.h * 0.08, RR.w * 0.24); });
    frameAndText(L, spec, RR, value, unit, lay === "bleed");
  } else if (lay === "emblem") {
    clipRect(L, R, () => { (GROUNDS[spec.ground || "rays"] || GROUNDS.rays).draw(L, R, r); big(motifs[0], W / 2, R.y + R.h * 0.5, R.w * 0.34); if (motifs[1]) big(motifs[1], W / 2 + R.w * 0.28, R.y + R.h * 0.22, R.w * 0.12); });
    frameAndText(L, spec, R, value, unit, false);
  } else if (lay === "glyph") {
    clipRect(L, R, () => { (GROUNDS[spec.ground || "plain"] || GROUNDS.plain).draw(L, R, r); const ch = (spec.glyph || "下").slice(0, 1);
      const draw = (g) => { g.globalCompositeOperation = "source-over"; g.font = FONT(spec.glyphWeight || 800, R.w * 0.86); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(ch, W / 2, R.y + R.h * 0.5); };
      on(L, { tone: 0.9, field: 0.9, spot: 0.25 }, draw);
      relief(L, draw, 1, [1.2, 3, 8]);
      if (motifs[0] && motifs[0] !== "none") big(motifs[0], R.x + R.w * 0.8, R.y + R.h * 0.18, R.w * 0.11); });
    frameAndText(L, spec, R, value, unit, false);
  } else if (lay === "pattern") {
    clipRect(L, { x: 12, y: 12, w: W - 24, h: H - 24 }, () => { const k = motifs[0]; const step = 46 + Math.floor(r() * 18); let row = 0; for (let y = 6; y < H; y += step * 0.86, row++) for (let x = (row % 2 ? step / 2 : 0) + 6; x < W; x += step) big(k, x, y, step * 0.32); });
    on(L, { solid: 1, tone: 1, height: 1, spot: 1, field: 1 }, (g) => { g.globalCompositeOperation = "destination-out"; g.fillRect(20, H - 64, 150, 44); });
    on(L, { solid: 1 }, (g) => { g.globalCompositeOperation = "source-over"; g.fillStyle = "#fff"; g.fillRect(20, H - 64, 150, 44); });
    on(L, { solid: 1 }, (g) => { g.globalCompositeOperation = "destination-out"; g.fillRect(22, H - 62, 146, 40); });
    text(L, "HAIZ POST　" + (spec.title || ""), 30, H - 46, { w: 700, size: 10 });
    text(L, (spec.send ? "实 " + fmt(spec.send) : "") + "　" + value + " " + unit, 30, H - 30, { w: 400, size: 8 });
  }
  // 用户自己画的线（自由创作）
  if (spec.doodle && spec.doodle.length) {
    for (const st of spec.doodle) { const draw = (g) => { g.globalCompositeOperation = "source-over"; g.lineWidth = st.w || 6; g.beginPath(); st.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }; on(L, { [st.layer || "tone"]: st.v ?? 0.9 }, draw); relief(L, draw, 0.8, [1, 3, 7]); }
  }
  return L;
}
function clipRect(L, R, fn) { for (const k of LAYERS) { L[k].save(); L[k].beginPath(); L[k].rect(R.x, R.y, R.w, R.h); L[k].clip(); } fn(); for (const k of LAYERS) L[k].restore(); }
function frameAndText(L, spec, R, value, unit, bleed) {
  if (!bleed) { on(L, { solid: 1 }, (g) => { g.globalCompositeOperation = "source-over"; g.lineWidth = 1; g.strokeRect(R.x - 0.5, R.y - 0.5, R.w + 1, R.h + 1); if (spec.frame === "guilloche") guillocheBand(g, rectPath(R.x - 6, R.y - 6, R.w + 12, R.h + 12), { n: 8, amp: 2.4, waves: 110, width: 0.4 }); }); }
  if (bleed) { on(L, { solid: 1, tone: 1, field: 1, spot: 1 }, (g) => { g.globalCompositeOperation = "destination-out"; g.fillRect(R.x + 8, R.y + 8, 66, 15); g.fillRect(R.x + R.w - 80, R.y + R.h - 50, 72, 42); }); text(L, "HAIZ POST", R.x + 12, R.y + 19, { w: 700, size: 9 }); on(L, { solid: 1 }, (g) => { g.globalCompositeOperation = "source-over"; numerals(g, value, R.x + R.w - 74, R.y + R.h - 44, 26, 2.2); }); text(L, unit, R.x + R.w - 12, R.y + R.h - 12, { size: 8, align: "right" }); return; }
  text(L, "HAIZ POST", R.x, R.y - 9, { w: 700, size: 9 });
  text(L, spec.series || "", R.x + R.w, R.y - 9, { w: 400, size: 8, align: "right" });
  text(L, spec.title || "", R.x, R.y + R.h + 20, { w: 650, size: 14 });
  if (spec.send) text(L, "实 寄出 " + fmt(spec.send) + (spec.arrive ? "　抵达 " + fmt(spec.arrive) : ""), R.x, R.y + R.h + 36, { w: 400, size: 7.5 });
  on(L, { solid: 1 }, (g) => { g.globalCompositeOperation = "source-over"; numerals(g, value, R.x + R.w - value.length * 18 - 8, R.y + R.h + 10, 26, 2.2); });
  text(L, unit, R.x + R.w, R.y + R.h + 46, { size: 8, align: "right" });
}

// 打包成 ImageData：按媒介分配通道
export function pack(L, medium) {
  const get = (k) => L[k].getImageData(0, 0, L[k].canvas.width, L[k].canvas.height).data;
  const T = get("tone"), Hh = get("height"), S = get("spot"), F = get("field"), D = get("solid");
  const w = L.tone.canvas.width, h = L.tone.canvas.height; const out = new ImageData(w, h); const o = out.data;
  // 每层的值存在 alpha 与 rgb 的乘积里（白色 + 透明度），取 alpha
  for (let i = 0; i < o.length; i += 4) {
    const t = T[i + 3], hh = Hh[i + 3], s = S[i + 3], f = F[i + 3], d = D[i + 3];
    if (medium === "riso") { o[i] = t; o[i + 1] = Math.max(f, hh * 0.75); o[i + 2] = s; o[i + 3] = d; } // 第三墨：起伏做成柔和的“影子”色块
    else if (medium === "emboss") { o[i] = 0; o[i + 1] = Math.min(255, hh + t * 0.25); o[i + 2] = s; o[i + 3] = d; }
    else if (medium === "cyanotype") { o[i] = Math.min(255, Math.max(t, f * 0.85)); o[i + 1] = hh; o[i + 2] = 0; o[i + 3] = d; }
    else { o[i] = Math.min(255, Math.max(t, f * 0.4)); o[i + 1] = hh; o[i + 2] = s; o[i + 3] = d; }
  }
  return out;
}
