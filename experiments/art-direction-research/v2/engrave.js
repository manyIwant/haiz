// HAIZ POST · 第二代邮票：程序化凹版雕刻渲染（验证样本，不是正式 App 代码）
// 每一个场景只定义三个场：明暗 tone(u,v)、起伏 h(u,v)（雕刻线随形体弯曲）、套色 spot(u,v)。
// 渲染器把明暗翻译成雕刻线的粗细——这正是钞票与邮票凹版的语言，但每一枚都由种子与真实数据算出来。
import { rng, hashStr, moonPhase, perforated, seamPath } from "../future-post/stamp.js";
import { digitPath } from "../kit/kit.js";

export const W = 300, H = 372; // 逻辑尺寸，与第一代一致
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// 种子化的值噪声
function makeNoise(seed) {
  const r = rng(seed); const P = new Float32Array(512); for (let i = 0; i < 512; i++) P[i] = r();
  const h = (x, y) => P[((x * 73856093) ^ (y * 19349663)) & 511];
  return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi; const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); return mix(mix(h(xi, yi), h(xi + 1, yi), u), mix(h(xi, yi + 1), h(xi + 1, yi + 1), u), v); };
}
const fbm = (n, x, y) => 0.55 * n(x, y) + 0.3 * n(x * 2.1, y * 2.1) + 0.15 * n(x * 4.3, y * 4.3);
const segDist = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)); return Math.hypot(px - ax - t * dx, py - ay - t * dy); };

// ───────── 色板（凹版一色 + 套色一色 + 纸） ─────────
export const INKS = {
  harbor: { name: "港蓝", paper: "#efe9dc", ink: "#18263a", spot: "#d9824a" },
  jade: { name: "青玉", paper: "#ecebe1", ink: "#173a36", spot: "#d6a24a" },
  dusk: { name: "暮紫", paper: "#efe8e4", ink: "#2b2142", spot: "#e0846a" },
  umber: { name: "赭墨", paper: "#f1e8d8", ink: "#33241a", spot: "#4f8fa0" },
  night: { name: "夜", paper: "#16181b", ink: "#e9e1cc", spot: "#d79a49" },
  lamp: { name: "灯", paper: "#f2ede1", ink: "#1b1b19", spot: "#e2862a" },
};

// ───────── 场景 ─────────
// 坐标 u,v ∈ [0,1]，画心内。每个场景返回 { tone, h, spot, angle, spacing, overlay? }
export const SCENES = {
  sunset: { name: "返校 · 海上日", make(p, r, n) {
    const sx = 0.36 + r() * 0.3, hz = 0.56 + r() * 0.06, sy = hz - 0.08 - r() * 0.1, sr = 0.11 + r() * 0.03;
    const palms = []; const side = r() < 0.5 ? -1 : 1; const px = side < 0 ? 0.1 + r() * 0.08 : 0.82 + r() * 0.08;
    const top = [px + side * 0.05, 0.22 + r() * 0.06]; palms.push([[px, 1.0], [px + side * 0.02, 0.7], top]);
    for (let i = 0; i < 9; i++) { const a = -Math.PI * (0.05 + 0.9 * (i / 8)); const L = 0.17 + r() * 0.06; const ex = top[0] + Math.cos(a) * L * (1.1), ey = top[1] - Math.sin(a) * L * 0.55 + L * 0.35; palms.push([top, [mix(top[0], ex, 0.5), mix(top[1], ey, 0.5) - 0.03], [ex, ey + 0.04]]); }
    const palmD = (u, v) => { let d = 9; for (const pl of palms) for (let k = 0; k < pl.length - 1; k++) d = Math.min(d, segDist(u, v, pl[k][0], pl[k][1], pl[k + 1][0], pl[k + 1][1]) - (k === 0 && pl === palms[0] ? 0.012 : 0.006 * (1 - k * 0.3))); return d; };
    return {
      angle: 0, spacing: 3.0,
      tone(u, v) {
        if (palmD(u, v) < 0) return 1;
        const ds = Math.hypot(u - sx, (v - sy) * 1.05);
        if (v < hz) { if (ds < sr) return 0; return clamp(0.18 + 0.55 * (1 - v / hz) ** 1.4 - 0.5 * Math.exp(-((ds - sr) ** 2) / 0.012) + 0.08 * fbm(n, u * 6, v * 3)); }
        const col = Math.abs(u - sx) < (0.05 + (v - hz) * 0.35) * (0.6 + 0.6 * n(u * 30, v * 90)) ? 0.25 : 1;
        return clamp((0.45 + 0.35 * (v - hz) / (1 - hz) + 0.15 * fbm(n, u * 8, v * 30)) * col);
      },
      h(u, v) { return v < hz ? 0 : 0.0035 * Math.sin(u * 46 + n(u * 4, v * 20) * 6) * (0.4 + (v - hz) * 3); },
      spot(u, v) { if (palmD(u, v) < 0) return 0; const ds = Math.hypot(u - sx, (v - sy) * 1.05); if (v < hz) return ds < sr ? 1 : 0.35 * Math.exp(-((ds - sr) ** 2) / 0.02); const col = Math.abs(u - sx) < 0.06 + (v - hz) * 0.3; return col ? 0.55 * n(u * 30, v * 80) : 0; },
    };
  } },
  moon: { name: "月考 · 月相（真实）", make(p, r, n) {
    const ph = p.arrive ? moonPhase(new Date(p.arrive)) : 0.5; const cx = 0.5, cy = 0.44, R = 0.31;
    const la = ph * Math.PI * 2; const L = [Math.sin(la), -0.15, -Math.cos(la)]; // 太阳方向
    const stars = Array.from({ length: 40 }, () => [r(), r() * 0.95, 0.003 + r() * 0.006]);
    return {
      angle: 0, spacing: 2.8,
      tone(u, v) {
        const x = (u - cx) / R, y = (v - cy) / R, rr = x * x + y * y;
        if (rr < 1) { const z = -Math.sqrt(1 - rr); const lit = Math.max(0, -(x * L[0] + y * L[1] + z * L[2])); const crater = 0.18 * smooth(0.55, 0.75, fbm(n, u * 9, v * 9)); return clamp(0.12 + 0.78 * (1 - Math.pow(lit, 0.7)) + crater * lit); }
        for (const s of stars) if (Math.hypot(u - s[0], v - s[1]) < s[2]) return 0;
        return clamp(0.78 + 0.12 * fbm(n, u * 3, v * 3) - 0.35 * Math.exp(-((Math.sqrt(rr) - 1) ** 2) / 0.02));
      },
      h(u, v) { const x = (u - cx) / R, y = (v - cy) / R, rr = x * x + y * y; return rr < 1 ? -0.07 * R * Math.sqrt(1 - rr) * 1.6 : 0; },
      spot(u, v) { const x = (u - cx) / R, y = (v - cy) / R, rr = x * x + y * y; if (rr >= 1) return 0; const z = -Math.sqrt(1 - rr); const lit = Math.max(0, -(x * L[0] + y * L[1] + z * L[2])); return 0.75 * smooth(0.15, 0.6, lit); },
      phase: ph,
    };
  } },
  pendulum: { name: "物理 · 摆", make(p, r, n) {
    const pv = [0.5, 0.06], Ls = 0.6 + r() * 0.08, k = 7, a0 = 0.62 + r() * 0.15;
    const balls = Array.from({ length: k }, (_, i) => { const a = -a0 + (2 * a0 * i) / (k - 1); return [pv[0] + Ls * Math.sin(a), pv[1] + Ls * Math.cos(a), i === k - 1 ? 0.068 : 0.055]; });
    return {
      angle: Math.PI / 2, spacing: 2.6,
      tone(u, v) {
        for (const [bx, by, br] of balls) { const x = (u - bx) / br, y = (v - by) / br, rr = x * x + y * y; if (rr < 1) { const z = Math.sqrt(1 - rr); const lit = clamp(-x * 0.5 - y * 0.6 + z * 0.62); return clamp(0.08 + 0.9 * (1 - lit)); } }
        for (const [bx, by] of balls) if (segDist(u, v, pv[0], pv[1], bx, by) < 0.0028) return 0.95;
        if (Math.abs(v - pv[1]) < 0.006 && Math.abs(u - 0.5) < 0.22) return 1;
        const arc = Math.abs(Math.hypot(u - pv[0], v - pv[1]) - Ls); if (arc < 0.002) return 0.7;
        return clamp(0.12 + 0.42 * v * v + 0.1 * fbm(n, u * 5, v * 5));
      },
      h(u, v) { for (const [bx, by, br] of balls) { const x = (u - bx) / br, y = (v - by) / br, rr = x * x + y * y; if (rr < 1) return 0.5 * br * Math.sqrt(1 - rr) * 0.6; } return 0; },
      spot(u, v) { const [bx, by, br] = balls[k - 1]; const d = Math.hypot(u - bx, v - by); return d < br ? 0.9 : 0.25 * Math.exp(-((d - br) ** 2) / 0.003); },
    };
  } },
  waves: { name: "物理 · 干涉", make(p, r, n) {
    const s1 = [0.32 + r() * 0.06, 0.38 + r() * 0.1], s2 = [0.66 + r() * 0.06, 0.42 + r() * 0.1], k = 55 + r() * 25;
    const f = (u, v) => Math.cos(k * Math.hypot(u - s1[0], v - s1[1])) + Math.cos(k * Math.hypot(u - s2[0], v - s2[1]));
    return {
      angle: (r() - 0.5) * 0.4, spacing: 2.7,
      tone(u, v) { const a = f(u, v); return clamp(0.48 - 0.24 * a + 0.05 * n(u * 10, v * 10)); },
      h(u, v) { return 0.0045 * f(u, v); },
      spot(u, v) { return f(u, v) > 1.4 ? 0.8 : 0; },
    };
  } },
  flask: { name: "化学 · 烧瓶", make(p, r, n) {
    const neck = 0.075, top = 0.12, shoulder = 0.42, base = 0.88, bw = 0.34, lvl = 0.6 + r() * 0.1;
    const half = (v) => v < top ? -1 : v < shoulder ? neck : v < base ? neck + (bw - neck) * ((v - shoulder) / (base - shoulder)) : -1;
    const bubbles = Array.from({ length: 9 }, () => [0.5 + (r() - 0.5) * 0.3, lvl + 0.04 + r() * (base - lvl - 0.08), 0.008 + r() * 0.018]);
    return {
      angle: 0, spacing: 2.8,
      tone(u, v) {
        const hw = half(v); const d = Math.abs(u - 0.5);
        if (hw > 0 && d < hw) { const e = (hw - d) / hw; const edge = Math.exp(-e * 14); for (const b of bubbles) if (Math.hypot(u - b[0], v - b[1]) < b[2]) return 0.05; return clamp((v > lvl ? 0.5 : 0.08) + 0.75 * edge + (v > lvl ? 0.12 * fbm(n, u * 12, v * 12) : 0)); }
        if (hw > 0 && d < hw + 0.008) return 1;
        if (v >= base && v < base + 0.012 && d < bw + 0.01) return 1;
        return clamp(0.1 + 0.25 * smooth(0.95, 0.4, Math.hypot(u - 0.5, v - 0.6)) * 0 + 0.12 + 0.18 * (v > base ? 1 : 0) + 0.06 * n(u * 8, v * 8));
      },
      h(u, v) { const hw = half(v); const d = Math.abs(u - 0.5); return hw > 0 && d < hw && v > lvl ? 0.004 * Math.sin(u * 60 + v * 20) : 0; },
      spot(u, v) { const hw = half(v); const d = Math.abs(u - 0.5); return hw > 0 && d < hw && v > lvl ? 0.85 : 0; },
    };
  } },
  leaf: { name: "生物 · 叶", make(p, r, n) {
    const rot = (r() - 0.5) * 0.7; const c = Math.cos(rot), s = Math.sin(rot);
    const loc = (u, v) => { const x = u - 0.5, y = v - 0.5; return [x * c - y * s, x * s + y * c]; };
    const inLeaf = (x, y) => { const t = (y + 0.42) / 0.84; if (t < 0 || t > 1) return -1; const w = 0.3 * Math.sin(Math.PI * Math.pow(t, 0.8)) * (1 - 0.1 * t); return w - Math.abs(x); };
    const vein = (x, y) => { const mid = Math.abs(x); let d = mid; for (let i = 1; i < 10; i++) { const y0 = -0.36 + i * 0.075; const yy = y - y0 + mid * 0.9; d = Math.min(d, Math.abs(yy) * 0.9 + 0.0); } return d; };
    return {
      angle: rot + 0.9, spacing: 2.5,
      tone(u, v) { const [x, y] = loc(u, v); const e = inLeaf(x, y); if (e > 0) { const vd = vein(x, y); if (vd < 0.006) return 0.05; return clamp(0.32 + 0.38 * smooth(0.0, 0.05, vd) * (0.6 + 0.4 * Math.abs(x) / 0.3) + 0.4 * Math.exp(-e * 60)); } if (Math.abs(x) < 0.006 && y > 0.4 && y < 0.5) return 1; return clamp(0.08 + 0.1 * fbm(n, u * 6, v * 6)); },
      h(u, v) { const [x, y] = loc(u, v); return inLeaf(x, y) > 0 ? 0.004 * Math.cos(vein(x, y) * 120) : 0; },
      spot(u, v) { const [x, y] = loc(u, v); return inLeaf(x, y) > 0 ? 0.45 + 0.3 * n(u * 20, v * 20) : 0; },
    };
  } },
  glyph: { name: "字", make(p, r, n) {
    // 用离屏画布把关键字栅格化，再用模糊后的蒙版求法线，得到浮雕光影
    const S = 160; const c = document.createElement("canvas"); c.width = c.height = S; const g = c.getContext("2d");
    g.fillStyle = "#000"; g.fillRect(0, 0, S, S); g.fillStyle = "#fff"; g.font = `800 ${S * 0.82}px "HAIZ Sans", "Noto Sans SC", sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(p.keyChar || "下", S / 2, S * 0.54);
    const m = g.getImageData(0, 0, S, S).data; const A = new Float32Array(S * S); for (let i = 0; i < S * S; i++) A[i] = m[i * 4] / 255;
    const blur = (src, rad) => { const out = new Float32Array(S * S), tmp = new Float32Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let s = 0, k = 0; for (let d = -rad; d <= rad; d++) { const xx = x + d; if (xx >= 0 && xx < S) { s += src[y * S + xx]; k++; } } tmp[y * S + x] = s / k; } for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let s = 0, k = 0; for (let d = -rad; d <= rad; d++) { const yy = y + d; if (yy >= 0 && yy < S) { s += tmp[yy * S + x]; k++; } } out[y * S + x] = s / k; } return out; };
    const B = blur(A, 4);
    const at = (arr, u, v) => { const x = clamp(Math.round(u * (S - 1)), 0, S - 1), y = clamp(Math.round(v * (S - 1)), 0, S - 1); return arr[y * S + x]; };
    const map = (u, v) => [0.5 + (u - 0.5) * 1.02, 0.48 + (v - 0.5) * 0.86];
    return {
      angle: -0.6 + r() * 0.3, spacing: 2.5,
      tone(u, v) { const [x, y] = map(u, v); const a = at(A, x, y); const e = 1 / S; const gx = at(B, x + e, y) - at(B, x - e, y), gy = at(B, x, y + e) - at(B, x, y - e); if (a > 0.5) return clamp(0.36 + 2.6 * (gx * 0.6 + gy * 0.8)); return clamp(0.2 + 0.5 * at(B, x - 0.02, y - 0.02) * 0 + 0.55 * at(B, x - 0.03, y - 0.03) * (1 - a) + 0.06 * n(u * 8, v * 8)); },
      h(u, v) { const [x, y] = map(u, v); return 0.012 * at(B, x, y); },
      spot(u, v) { const [x, y] = map(u, v); return at(A, x, y) > 0.5 ? 0.7 : 0; },
    };
  } },
  typhoon: { name: "台风眼", make(p, r, n) {
    const cx = 0.5 + (r() - 0.5) * 0.1, cy = 0.46 + (r() - 0.5) * 0.1, tw = 2.4 + r();
    const f = (u, v) => { const x = u - cx, y = v - cy, rr = Math.hypot(x, y), th = Math.atan2(y, x); return Math.cos(th * 2 + Math.log(rr + 0.02) * tw * 2.4 + fbm(n, u * 5, v * 5) * 2.2); };
    return {
      angle: 0.3, spacing: 2.6,
      tone(u, v) { const rr = Math.hypot(u - cx, v - cy); if (rr < 0.035) return 0.02; return clamp((0.5 + 0.35 * f(u, v)) * smooth(0.02, 0.12, rr) * (1 - 0.35 * smooth(0.3, 0.6, rr)) + 0.08); },
      h(u, v) { return 0.006 * f(u, v); },
      spot(u, v) { const rr = Math.hypot(u - cx, v - cy); return rr < 0.07 ? 0.8 * (1 - rr / 0.07) : 0; },
    };
  } },
  desklamp: { name: "晚修 · 台灯", make(p, r, n) {
    const hx = 0.62 + r() * 0.1, hy = 0.22, desk = 0.72;
    const inCone = (u, v) => { if (v < hy) return 0; const w = (v - hy) * 0.55 + 0.03; return smooth(w, w * 0.6, Math.abs(u - hx + (v - hy) * 0.25)); };
    return {
      angle: 0, spacing: 2.9,
      tone(u, v) {
        if (segDist(u, v, hx, hy, hx + 0.12, hy - 0.12) < 0.008 || segDist(u, v, hx + 0.12, hy - 0.12, hx + 0.2, desk) < 0.008) return 2;
        const hd = Math.hypot((u - hx) / 1.4, v - hy); if (hd < 0.05 && v < hy + 0.01) return 2;
        if (v > desk) { const pool = Math.exp(-(((u - hx + 0.12) / 0.3) ** 2) - (((v - desk - 0.08) / 0.07) ** 2)); return clamp(0.62 - 0.55 * pool + 0.1 * n(u * 30, v * 6)); }
        return clamp(0.82 - 0.7 * inCone(u, v) + 0.08 * fbm(n, u * 4, v * 4));
      },
      h(u, v) { return v > desk ? 0.0015 * Math.sin(u * 40) : 0; },
      spot(u, v) { return v > desk ? 0.6 * Math.exp(-(((u - hx + 0.12) / 0.3) ** 2) - (((v - desk - 0.08) / 0.07) ** 2)) : 0.45 * inCone(u, v); },
    };
  } },
};
export const SCENE_KEYS = Object.keys(SCENES);
const SUBJECT_SCENES = { physics: ["pendulum", "waves"], chemistry: ["flask"], biology: ["leaf"], exam: ["moon", "glyph"], return: ["sunset"], campus: ["sunset", "typhoon"], chinese: ["glyph"], english: ["glyph"], math: ["waves", "typhoon"], pe: ["sunset"], night: ["desklamp"] };
const SUBJECT_INKS = { physics: ["harbor", "lamp"], chemistry: ["jade", "harbor"], biology: ["jade", "umber"], exam: ["night", "dusk"], return: ["dusk", "harbor"], campus: ["harbor", "jade"], chinese: ["umber", "lamp"], english: ["umber", "dusk"], math: ["dusk", "harbor"], pe: ["jade", "lamp"], night: ["night", "umber"] };

// ───────── 组合 ─────────
export function composeV2({ seed, mode = "smart", item = {}, choices = {} }) {
  const r = rng(seed);
  const subj = item.subject || "campus";
  let scene = mode === "smart" ? (SUBJECT_SCENES[subj] || SCENE_KEYS)[Math.floor(r() * (SUBJECT_SCENES[subj] || SCENE_KEYS).length)] : SCENE_KEYS[Math.floor(r() * SCENE_KEYS.length)];
  let ink = mode === "smart" ? (SUBJECT_INKS[subj] || ["harbor"])[Math.floor(r() * 2) % (SUBJECT_INKS[subj] || ["harbor"]).length] : Object.keys(INKS)[Math.floor(r() * 6)];
  if (choices.scene) scene = choices.scene; if (choices.ink) ink = choices.ink;
  const days = item.arrive && item.send ? Math.max(1, Math.round((new Date(item.arrive) - new Date(item.send)) / 864e5)) : null;
  return { engine: "haiz-post/0.2-intaglio", seed, mode, scene, ink, frame: choices.frame || ["rule", "band", "bleed"][Math.floor(r() * 3)], keyChar: item.keyChar || "下", title: item.title || "", label: item.label || "", series: item.series || "第一辑", send: item.send || null, arrive: item.arrive || null, days, misreg: [(r() - 0.5) * 3, (r() - 0.5) * 3], s2: Math.floor(r() * 1e9) };
}

// ───────── 渲染 ─────────
// opts: { scale, engrave: 0..1（雕刻进度，按线条顺序出现）, spot: 0..1, paperOnly }
const cache = new Map();
export function renderIntaglio(spec, opts = {}) {
  const scale = opts.scale || 2;
  const key = JSON.stringify([spec.seed, spec.scene, spec.ink, spec.frame, spec.keyChar, spec.days, spec.arrive, scale, Math.round((opts.engrave ?? 1) * 200), Math.round((opts.spot ?? 1) * 20), opts.postmark || "", opts.reply || "", opts.noText ? 1 : 0, Math.round((opts.replyW ?? 700) / 50)]);
  if (cache.has(key)) return cache.get(key);
  const C = INKS[spec.ink] || INKS.harbor;
  const cv = document.createElement("canvas"); cv.width = W * scale; cv.height = H * scale;
  const g = cv.getContext("2d"); g.scale(scale, scale);
  const r = rng(spec.s2), n = makeNoise(spec.s2 + 1);
  const sc = SCENES[spec.scene].make(spec, rng(spec.s2 + 2), makeNoise(spec.s2 + 3));
  // 纸：底色 + 颗粒 + 纤维
  g.fillStyle = C.paper; g.fillRect(0, 0, W, H);
  const dark = spec.ink === "night";
  for (let i = 0; i < 2600; i++) { g.fillStyle = dark ? `rgba(255,255,255,${0.02 + r() * 0.03})` : `rgba(60,40,20,${0.02 + r() * 0.04})`; g.fillRect(r() * W, r() * H, 0.6, 0.6); }
  g.strokeStyle = dark ? "rgba(255,255,255,.05)" : "rgba(80,60,30,.07)"; g.lineWidth = 0.35;
  for (let i = 0; i < 70; i++) { const x = r() * W, y = r() * H, a = r() * 6.28, L = 3 + r() * 9; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * L * 0.5 + (r() - 0.5) * 3, y + Math.sin(a) * L * 0.5 + (r() - 0.5) * 3, x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
  // 画心
  const bleed = spec.frame === "bleed";
  const ix = bleed ? 14 : 26, iy = bleed ? 14 : 30, iw = W - ix * 2, ih = H - iy - (bleed ? 14 : 58);
  // 套色层（颗粒网点，正片叠底，错位）
  const sp = opts.spot ?? 1;
  if (sp > 0) {
    g.save(); g.beginPath(); g.rect(ix, iy, iw, ih); g.clip(); g.globalCompositeOperation = dark ? "screen" : "multiply"; g.fillStyle = C.spot;
    const [mx, my] = spec.misreg; const step = 1.1;
    for (let y = 0; y < ih; y += step) for (let x = 0; x < iw; x += step) { const c = sc.spot(x / iw, y / ih) * sp; if (c > 0 && r() < c * 0.92) g.fillRect(ix + x + mx, iy + y + my, step * 1.05, step * 1.05); }
    g.restore();
  }
  // 雕刻线
  const engrave = opts.engrave ?? 1;
  g.save(); g.beginPath(); g.rect(ix, iy, iw, ih); g.clip(); g.fillStyle = C.ink;
  const spacing = sc.spacing; const a = sc.angle || 0; const ca = Math.cos(a), sa = Math.sin(a);
  const diag = Math.hypot(iw, ih); const nLines = Math.ceil(diag / spacing); const ds = 0.9;
  const total = nLines; let drawn = 0; const limit = engrave * total;
  for (let li = 0; li < nLines; li++) {
    if (li > limit) break;
    const part = Math.min(1, limit - li); // 最后一条线只刻了一部分：刀还在走
    const t = (li - nLines / 2) * spacing;
    let upper = [], lower = [], open = false;
    const flush = () => { if (upper.length > 1) { g.beginPath(); g.moveTo(upper[0][0], upper[0][1]); for (const q of upper) g.lineTo(q[0], q[1]); for (let k = lower.length - 1; k >= 0; k--) g.lineTo(lower[k][0], lower[k][1]); g.closePath(); g.fill(); } upper = []; lower = []; };
    const sMax = diag / 2 * part * 2 - diag / 2;
    for (let s = -diag / 2; s <= Math.min(diag / 2, sMax); s += ds) {
      let px = iw / 2 + s * ca - t * sa, py = ih / 2 + s * sa + t * ca;
      const u0 = px / iw, v0 = py / ih;
      if (u0 < -0.02 || u0 > 1.02 || v0 < -0.02 || v0 > 1.02) { flush(); continue; }
      const hh = sc.h(clamp(u0), clamp(v0)) * ih;
      px += -sa * hh; py += ca * hh;
      const u = clamp(px / iw), v = clamp(py / ih);
      const t0 = sc.tone(u, v); const d = t0 > 1.2 ? 1 : dark ? 1 - t0 : t0; // 暗纸：墨是亮的，覆盖率 = 亮度
      const w = spacing * (d < 0.04 ? 0 : 0.06 + 0.9 * Math.pow(d, 1.05));
      if (w <= 0.05) { flush(); continue; }
      const nx = -sa * w / 2, ny = ca * w / 2;
      upper.push([ix + px + nx, iy + py + ny]); lower.push([ix + px - nx, iy + py - ny]);
    }
    flush(); drawn++;
  }
  g.restore();
  // 框与文字
  const font = (w, s) => `${w} ${s}px "HAIZ Sans", "Noto Sans SC", sans-serif`;
  g.fillStyle = C.ink; g.strokeStyle = C.ink;
  if (opts.noText) {} else if (!bleed) {
    g.lineWidth = 1; g.strokeRect(ix - 0.5, iy - 0.5, iw + 1, ih + 1);
    if (spec.frame === "band") { g.lineWidth = 0.4; g.strokeRect(ix - 5, iy - 5, iw + 10, ih + 10); for (let k = 0; k < 3; k++) { g.beginPath(); for (let x = ix - 5; x <= ix + iw + 5; x += 1) { const y = iy - 2.5 + 1.6 * Math.sin(x * 0.35 + k * 2.1); x === ix - 5 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); } }
    g.font = font(700, 9); g.textBaseline = "alphabetic"; g.fillText("HAIZ POST", ix, iy - 9);
    g.textAlign = "right"; g.font = font(400, 8); g.fillText(spec.series + (spec.days ? "" : "　·　号"), ix + iw, iy - 9); g.textAlign = "left";
    g.font = font(650, 15); g.fillText(SCENES[spec.scene].name, ix, iy + ih + 20);
    if (spec.send) { g.font = font(400, 8); g.globalAlpha = 0.8; g.fillText("实 寄出 " + fmt(spec.send) + (spec.arrive ? "　抵达 " + fmt(spec.arrive) : ""), ix, iy + ih + 36); g.globalAlpha = 1; }
    // 面值：路上天数（真实）。用时数字。
    const val = String(spec.days ?? (1 + (spec.seed % 30)));
    const hgt = 30; g.save(); g.translate(ix + iw - val.length * hgt * 0.95 - 6, iy + ih + 8); g.lineWidth = 2.2; g.lineJoin = "bevel";
    for (let i = 0; i < val.length; i++) { const pth = new Path2D(digitPath(val[i], val[i], 1, { x: i * hgt * 0.95, y: 0, s: hgt })); g.stroke(pth); }
    g.restore(); g.font = font(400, 8); g.textAlign = "right"; g.fillText(spec.days ? "天" : "号", ix + iw, iy + ih + 46); g.textAlign = "left";
  } else {
    // 出血构图：文字压在画面上，用纸色挖空的小牌
    g.fillStyle = C.paper; g.fillRect(ix + 8, iy + 8, 64, 15); g.fillStyle = C.ink; g.font = font(700, 9); g.fillText("HAIZ POST", ix + 12, iy + 19);
    const val = String(spec.days ?? (1 + (spec.seed % 30))); const hgt = 34; const bw = val.length * hgt * 0.95 + 16;
    g.fillStyle = C.paper; g.fillRect(ix + iw - bw - 6, iy + ih - hgt - 22, bw, hgt + 16); g.strokeStyle = C.ink; g.lineWidth = 2.4; g.lineJoin = "bevel";
    g.save(); g.translate(ix + iw - bw + 2, iy + ih - hgt - 14); for (let i = 0; i < val.length; i++) g.stroke(new Path2D(digitPath(val[i], val[i], 1, { x: i * hgt * 0.95, y: 0, s: hgt }))); g.restore();
    g.fillStyle = C.ink; g.font = font(400, 8); g.textAlign = "right"; g.fillText(spec.days ? "天" : "号", ix + iw - 9, iy + ih - 8); g.textAlign = "left";
    g.fillStyle = C.paper; g.fillRect(ix + 8, iy + ih - 26, 120, 18); g.fillStyle = C.ink; g.font = font(650, 11); g.fillText(SCENES[spec.scene].name, ix + 12, iy + ih - 13);
  }
  // 抵达邮戳、回信
  if (opts.postmark) {
    g.save(); g.translate(W * 0.64, H * 0.6); g.rotate(-0.22); g.globalAlpha = 0.82; g.strokeStyle = dark ? C.ink : "#1d1d1b"; g.fillStyle = g.strokeStyle;
    g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, 44, 0, 7); g.stroke(); g.lineWidth = 0.6; g.beginPath(); g.arc(0, 0, 37, 0, 7); g.stroke();
    g.textAlign = "center"; g.font = font(400, 9); g.fillText("抵 达", 0, -12); g.font = font(700, 12); g.fillText(fmt(opts.postmark), 0, 5); g.font = font(400, 7); g.fillText("实 · HAIZ POST", 0, 19);
    g.lineWidth = 1; for (let k = 0; k < 4; k++) { g.beginPath(); for (let x = 50; x < 150; x += 2) { const y = -14 + k * 9 + 2.5 * Math.sin(x * 0.12); x === 50 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
    g.restore();
  }
  if (opts.reply) { g.save(); g.translate(W * 0.73, H * 0.3); g.rotate(-0.1); g.textAlign = "center"; g.font = font(Math.round(opts.replyW ?? 760), 30); g.fillStyle = dark ? C.ink : "#1d1d1b"; g.globalAlpha = 0.92; g.fillText(opts.reply, 0, 0); g.restore(); }
  if (cache.size > 300) cache.clear();
  cache.set(key, cv);
  return cv;
}
export function fmt(iso) { const d = new Date(new Date(iso).getTime() + 8 * 3600e3); return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")}`; }

// ───────── 在显示画布上画：整枚 / 半枚（带撕开的纤维） ─────────
export const perfPath = () => new Path2D(perforated(W, H));
export function seamPts(spec) { return seamPath(spec, W, H); }
// 纤维：沿时间缝生长，两半各有一套（同一个种子），重逢时互相穿插
export function fibers(spec, side) {
  const r = rng(spec.seed * 31 + (side === "past" ? 1 : 2)); const pts = seamPath(spec, W, H); const out = [];
  for (let k = 0; k < pts.length - 1; k++) { const [ax, ay] = pts[k], [bx, by] = pts[k + 1]; const L = Math.hypot(bx - ax, by - ay); for (let s = 0; s < L; s += 1.6) { const t = s / L; const x = ax + (bx - ax) * t, y = ay + (by - ay) * t; const dir = side === "past" ? 1 : -1; out.push([x, y, dir * (1 + r() * 4.5), (r() - 0.5) * 3, 0.25 + r() * 0.5]); } }
  return out;
}
export function drawStamp(ctx, spec, { x = 0, y = 0, s = 1, rot = 0, half = null, engrave = 1, spot = 1, postmark = null, reply = null, replyW = 760, shadow = 0, tilt = 0, fiber = 0, alpha = 1 } = {}) {
  const tex = renderIntaglio(spec, { scale: 2, engrave, spot, postmark, reply, replyW });
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  if (tilt) ctx.transform(1, tilt * 0.05, 0, 1, 0, 0);
  const clip = new Path2D(); const perf = perfPath();
  if (half) { const sp = seamPath(spec, W, H); const pts = half === "past" ? [[0, 0], ...sp, [0, H]] : [[W, 0], ...sp, [W, H]]; const hp = new Path2D(); hp.moveTo(pts[0][0], pts[0][1]); for (const q of pts) hp.lineTo(q[0], q[1]); hp.closePath(); ctx.save(); ctx.clip(hp); }
  if (shadow) { ctx.save(); ctx.shadowColor = `rgba(0,0,0,${0.18 * shadow})`; ctx.shadowBlur = 18 * shadow; ctx.shadowOffsetY = 8 * shadow; ctx.fillStyle = INKS[spec.ink].paper; ctx.fill(perf); ctx.restore(); }
  ctx.save(); ctx.clip(perf); ctx.drawImage(tex, 0, 0, W, H); ctx.restore();
  if (half) ctx.restore();
  if (half && fiber > 0) { // 撕口纤维
    const C = INKS[spec.ink]; ctx.strokeStyle = C.paper; ctx.lineWidth = 0.6;
    for (const [fx, fy, dx, dy, w] of fibers(spec, half)) { if (fy < 4 || fy > H - 4) continue; ctx.globalAlpha = alpha * fiber * 0.9; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + dx * fiber * (half === "past" ? 1 : 1), fy + dy * fiber); ctx.stroke(); }
    ctx.globalAlpha = alpha;
  }
  ctx.restore();
}
