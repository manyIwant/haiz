// HAIZ POST · 程序化邮票引擎（验证样本，不是正式 App 代码）
// 原则：随机性负责丰富度，设计规则负责品质。同一个种子永远得到同一枚邮票。
// 寄出时把 spec（JSON）随信保存，以后引擎升级也能原样复现。
import { numeralSVG } from "../kit/kit.js";

export const ENGINE = "haiz-post/0.1";
// ───────── 种子 ─────────
export function hashStr(s) { let h = 2166136261 >>> 0; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const range = (r, a, b) => a + (b - a) * r();
const f = (n) => Math.round(n * 10) / 10;

// ───────── 色板：每枚最多三种油墨 ─────────
export const PALETTES = {
  inkblue: { name: "墨蓝", paper: "#f1ece0", key: "#1f2b3d", spot: "#6f90b2" },
  seasalt: { name: "海盐", paper: "#edf0ea", key: "#1f3b3a", spot: "#86b5a8" },
  ochre: { name: "赭石", paper: "#f3eadb", key: "#3a2a1d", spot: "#c98a4b" },
  olive: { name: "橄榄", paper: "#eeebdc", key: "#2f3621", spot: "#a1a663" },
  dusk: { name: "暮紫", paper: "#efe9e7", key: "#2c2440", spot: "#9a86b8" },
  night: { name: "夜印", paper: "#1b1d1f", key: "#ebe5d5", spot: "#c99b4f" },
  lamp: { name: "灯", paper: "#f3efe4", key: "#1c1c1a", spot: "#e2862a" },
};
// ───────── 学科 / 事件 → 意象（智能生成用） ─────────
export const SUBJECTS = {
  physics: { label: "物理", motifs: ["pendulum", "waves"], palette: ["inkblue", "lamp"] },
  chemistry: { label: "化学", motifs: ["lattice", "flask"], palette: ["seasalt", "inkblue"] },
  biology: { label: "生物", motifs: ["leaf", "cell"], palette: ["olive", "seasalt"] },
  math: { label: "数学", motifs: ["lissajous", "spiral"], palette: ["dusk", "inkblue"] },
  chinese: { label: "语文", motifs: ["glyph"], palette: ["ochre", "lamp"] },
  english: { label: "英语", motifs: ["glyph"], palette: ["ochre", "dusk"] },
  pe: { label: "体育", motifs: ["track"], palette: ["olive", "lamp"] },
  exam: { label: "考试", motifs: ["glyph", "spiral"], palette: ["night", "dusk"] },
  campus: { label: "校园", motifs: ["sun", "palm", "bell"], palette: ["lamp", "seasalt"] },
  return: { label: "返校", motifs: ["bell", "sun"], palette: ["lamp", "ochre"] },
};
export const MOTIFS = ["pendulum", "waves", "lattice", "flask", "leaf", "cell", "lissajous", "spiral", "glyph", "track", "sun", "palm", "bell", "typhoon", "moon"];
export const MOTIF_NAMES = { pendulum: "摆", waves: "干涉", lattice: "晶格", flask: "烧瓶", leaf: "叶脉", cell: "细胞", lissajous: "李萨如", spiral: "螺线", glyph: "字", track: "跑道", sun: "海上日", palm: "椰叶", bell: "铃", typhoon: "台风眼", moon: "月相（真实）" };
export const GROUNDS = ["guilloche", "waves", "contour", "hatch", "dots", "plain"];
export const GROUND_NAMES = { guilloche: "扭索纹", waves: "波纹线", contour: "等高线", hatch: "排线", dots: "网点", plain: "素纸" };
export const LAYOUTS = ["center", "horizon", "crop", "numeral", "repeat"];
export const LAYOUT_NAMES = { center: "居中", horizon: "地平线", crop: "大裁切", numeral: "大面值", repeat: "重复" };

// ───────── 真实数据：月相（只用真实日期计算） ─────────
export function moonPhase(date) { const ref = Date.UTC(2000, 0, 6, 18, 14); const p = (((date.getTime() - ref) / 864e5) % 29.530588) / 29.530588; return (p + 1) % 1; }

// ───────── 组合：生成 spec ─────────
// item: { id, subject, title, keyChar, send: ISO, arrive: ISO|null }
// choices（自由创作）: { motif, ground, layout, palette, crop }
export function compose({ seed, mode = "smart", item = {}, choices = {} }) {
  const r = rng(seed);
  const subj = SUBJECTS[item.subject] || SUBJECTS.campus;
  let motif, palette, ground, layout;
  if (mode === "smart") { motif = pick(r, subj.motifs); palette = pick(r, subj.palette); }
  else { motif = pick(r, MOTIFS.filter((m) => m !== "moon" || item.arrive)); palette = pick(r, Object.keys(PALETTES)); }
  ground = pick(r, GROUNDS); layout = pick(r, LAYOUTS);
  // 设计规则 1：密的主体配疏的底纹
  const dense = ["lattice", "waves", "typhoon", "contour"];
  if (dense.includes(motif) && ["guilloche", "contour", "waves"].includes(ground)) ground = pick(r, ["hatch", "plain", "dots"]);
  // 规则 2：字主体不用重复构图
  if (motif === "glyph" && layout === "repeat") layout = "crop";
  // 规则 3：夜印只配细底纹
  if (palette === "night" && ground === "dots") ground = "guilloche";
  Object.assign({}, choices);
  if (choices.motif) motif = choices.motif; if (choices.ground) ground = choices.ground; if (choices.layout) layout = choices.layout; if (choices.palette) palette = choices.palette;
  const days = item.arrive && item.send ? Math.max(1, Math.round((new Date(item.arrive) - new Date(item.send)) / 864e5)) : null;
  return {
    engine: ENGINE, seed, mode, motif, ground, layout, palette,
    label: subj.label, title: item.title || "", keyChar: item.keyChar || (item.title || "下")[0],
    days, send: item.send || null, arrive: item.arrive || null,
    misreg: [f(range(r, -2.2, 2.2)), f(range(r, -2.2, 2.2))],
    crop: { s: f(range(r, 1.5, 2.1)), x: f(range(r, -0.25, 0.25)), y: f(range(r, -0.2, 0.25)) },
    rot: f(range(r, -14, 14)),
    g: { k: 3 + Math.floor(r() * 9), m: f(range(r, 0.35, 0.8)), n: 6 + Math.floor(r() * 10), a: f(range(r, 0.2, 1)) },
    s2: Math.floor(r() * 1e9),
  };
}

// ───────── 图形部件（全部为原创的程序化线稿） ─────────
const W = 300, H = 372, IN = 22; // 邮票尺寸与画心内缩
const IW = W - IN * 2, IH = H - IN * 2;
const poly = (pts, close = false) => "M" + pts.map((p) => f(p[0]) + "," + f(p[1])).join("L") + (close ? "Z" : "");
function guilloche(cx, cy, R, { k, m, n, a }, lines = 7) {
  let d = "";
  for (let j = 0; j < lines; j++) {
    const ph = (j / lines) * Math.PI * 2 / k;
    const pts = [];
    for (let i = 0; i <= 420; i++) {
      const t = (i / 420) * Math.PI * 2;
      const rr = R * (1 - m * 0.5 + m * 0.5 * Math.cos(k * t + ph)) * (1 - 0.08 * a * Math.sin(n * t));
      pts.push([cx + rr * Math.cos(t), cy + rr * Math.sin(t)]);
    }
    d += poly(pts, true);
  }
  return d;
}
function waveLines(x, y, w, h, r, count = 34) {
  let d = ""; const amp = range(r, 2, 7), fr = range(r, 2, 5), drift = range(r, 0.2, 1.4);
  for (let j = 0; j < count; j++) {
    const yy = y + (j / (count - 1)) * h; const pts = [];
    for (let i = 0; i <= 60; i++) { const xx = x + (i / 60) * w; pts.push([xx, yy + amp * Math.sin((i / 60) * Math.PI * fr + j * 0.18 * drift) * Math.sin((j / count) * Math.PI)]); }
    d += poly(pts);
  }
  return d;
}
function contour(x, y, w, h, r, count = 16) {
  const cx = x + w * range(r, 0.3, 0.7), cy = y + h * range(r, 0.3, 0.7); const ph = [range(r, 0, 6), range(r, 0, 6), range(r, 0, 6)];
  let d = "";
  for (let j = 1; j <= count; j++) {
    const base = (j / count) * Math.max(w, h) * 0.75; const pts = [];
    for (let i = 0; i <= 120; i++) { const t = (i / 120) * Math.PI * 2; const rr = base * (1 + 0.16 * Math.sin(3 * t + ph[0]) + 0.08 * Math.sin(5 * t + ph[1] + j * 0.2) + 0.05 * Math.sin(9 * t + ph[2])); pts.push([cx + rr * Math.cos(t), cy + rr * 0.8 * Math.sin(t)]); }
    d += poly(pts, true);
  }
  return d;
}
function hatch(x, y, w, h, r, gap = 5) { let d = ""; const ang = pick(r, [-1, 1]); for (let i = -h; i < w + h; i += gap) d += `M${f(x + i)},${f(y)}L${f(x + i + ang * h)},${f(y + h)}`; return d; }
function dots(x, y, w, h, r) { let s = ""; const cx = x + w * range(r, 0.2, 0.8), cy = y + h * range(r, 0.2, 0.8); for (let i = 0; i < w; i += 7) for (let j = 0; j < h; j += 7) { const dd = Math.hypot(x + i - cx, y + j - cy) / Math.hypot(w, h); const rr = 2.6 * (1 - dd * 1.4); if (rr > 0.25) s += `<circle cx="${f(x + i)}" cy="${f(y + j)}" r="${f(rr)}"/>`; } return s; }

// 主体：在 0..100 的方形里画，外部再缩放定位
function motifSVG(m, spec, r, ink, spot) {
  const S = (d, w = 1.1, c = ink) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  switch (m) {
    case "pendulum": { let o = S("M20,8L80,8", 1.6); const n = 9; for (let i = 0; i < n; i++) { const a = -0.75 + (1.5 * i) / (n - 1); const x = 50 + 70 * Math.sin(a), y = 8 + 70 * Math.cos(a); o += S(`M50,8L${f(x)},${f(y)}`, 0.5) + `<circle cx="${f(x)}" cy="${f(y)}" r="${i === n - 1 ? 6 : 4.2}" fill="${i === n - 1 ? spot : "none"}" stroke="${ink}" stroke-width="0.8"/>`; } o += S(poly(Array.from({ length: 41 }, (_, i) => { const a = -0.75 + 1.5 * i / 40; return [50 + 70 * Math.sin(a), 8 + 70 * Math.cos(a)]; })), 0.5); return o; }
    case "waves": { let o = ""; for (let i = 1; i < 16; i++) o += `<circle cx="34" cy="50" r="${i * 4.4}" fill="none" stroke="${ink}" stroke-width="0.55"/><circle cx="66" cy="50" r="${i * 4.4}" fill="none" stroke="${spot}" stroke-width="0.55"/>`; return o; }
    case "lattice": { let o = ""; const s = 11; for (let q = -4; q <= 4; q++) for (let p = -4; p <= 4; p++) { const x = 50 + s * (p + q / 2) * 1.0, y = 50 + s * q * 0.866; if (Math.hypot(x - 50, y - 50) > 46) continue; for (let k = 0; k < 3; k++) { const a = (k * Math.PI) / 3; const x2 = x + s * Math.cos(a), y2 = y + s * Math.sin(a); if (Math.hypot(x2 - 50, y2 - 50) < 46) o += S(`M${f(x)},${f(y)}L${f(x2)},${f(y2)}`, 0.6); } o += `<circle cx="${f(x)}" cy="${f(y)}" r="${(p + q) % 3 === 0 ? 2.6 : 1.5}" fill="${(p + q) % 3 === 0 ? spot : ink}"/>`; } return o; }
    case "flask": { const body = "M42,10L42,40L18,86Q16,92 22,92L78,92Q84,92 82,86L58,40L58,10Z"; let o = `<clipPath id="fl${spec.seed}"><path d="${body}"/></clipPath><g clip-path="url(#fl${spec.seed})">`; for (let y = 60; y < 96; y += 2.4) o += S(`M10,${y}Q30,${y - 2} 50,${y}T90,${y}`, 0.6, spot); o += `</g>` + S(body, 1.3) + S("M36,10L64,10", 1.6); for (let i = 0; i < 6; i++) o += `<circle cx="${f(40 + i * 4)}" cy="${f(56 - i * 7)}" r="${f(1.2 + (i % 3))}" fill="none" stroke="${ink}" stroke-width="0.6"/>`; return o; }
    case "leaf": { let o = S("M50,96C30,70 18,40 50,4C82,40 70,70 50,96Z", 1.2) + S("M50,96L50,8", 0.9); for (let i = 0; i < 9; i++) { const y = 84 - i * 8.5, L = 22 * Math.sin(((i + 1) / 10) * Math.PI); o += S(`M50,${f(y)}Q${f(50 - L * 0.6)},${f(y - 6)} ${f(50 - L)},${f(y - 13)}`, 0.6) + S(`M50,${f(y)}Q${f(50 + L * 0.6)},${f(y - 6)} ${f(50 + L)},${f(y - 13)}`, 0.6, i % 2 ? ink : spot); } return o; }
    case "cell": { let o = ""; for (let i = 0; i < 14; i++) { const a = r() * 6.28, rr = 18 + r() * 26; o += `<ellipse cx="${f(50 + Math.cos(a) * rr * 0.6)}" cy="${f(50 + Math.sin(a) * rr * 0.6)}" rx="${f(4 + r() * 5)}" ry="${f(2 + r() * 3)}" fill="none" stroke="${ink}" stroke-width="0.5" transform="rotate(${f(a * 57)} ${f(50 + Math.cos(a) * rr * 0.6)} ${f(50 + Math.sin(a) * rr * 0.6)})"/>`; } return o + `<circle cx="50" cy="50" r="44" fill="none" stroke="${ink}" stroke-width="1.2"/><circle cx="54" cy="46" r="11" fill="${spot}" opacity=".85"/><circle cx="54" cy="46" r="11" fill="none" stroke="${ink}" stroke-width="0.8"/>`; }
    case "lissajous": { const a = 3 + Math.floor(r() * 3), b = a + 1 + Math.floor(r() * 2), dl = r() * 3; const pts = Array.from({ length: 600 }, (_, i) => { const t = (i / 599) * Math.PI * 2; return [50 + 44 * Math.sin(a * t + dl), 50 + 44 * Math.sin(b * t)]; }); return S(poly(pts), 0.7) + `<circle cx="${f(pts[0][0])}" cy="${f(pts[0][1])}" r="3.4" fill="${spot}"/>`; }
    case "spiral": { const pts = []; for (let i = 0; i < 400; i++) { const t = i / 400 * Math.PI * 7; const rr = 1.2 * Math.exp(0.1306 * t); pts.push([50 + rr * Math.cos(t), 50 + rr * Math.sin(t)]); } let o = S(poly(pts), 1.0); let s = 46, x = 4, y = 4; for (let i = 0; i < 6; i++) { o += `<rect x="${f(x)}" y="${f(y)}" width="${f(s)}" height="${f(s)}" fill="none" stroke="${spot}" stroke-width="0.5"/>`; s *= 0.618; x += s * 0.3; y += s * 0.3; } return o; }
    case "glyph": { const id = "gh" + spec.seed; const T = (fill, dx = 0, dy = 0, op = 1) => `<text x="${50 + dx}" y="${84 + dy}" text-anchor="middle" font-size="90" font-weight="760" font-family="HAIZ Sans, Noto Sans SC, sans-serif" fill="${fill}" opacity="${op}">${spec.keyChar}</text>`; return `<defs><pattern id="${id}" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(${f(spec.rot + 35)})"><path d="M0,0L0,2.2" stroke="${ink}" stroke-width="0.75"/></pattern></defs>` + T(spot, 2.2, 1.6, 0.95) + T(`url(#${id})`); }
    case "track": { let o = ""; for (let i = 0; i < 8; i++) { const rx = 46 - i * 3.6, ry = 30 - i * 3.6; o += `<rect x="${f(50 - rx)}" y="${f(50 - ry)}" width="${f(rx * 2)}" height="${f(ry * 2)}" rx="${f(ry)}" fill="none" stroke="${i === 3 ? spot : ink}" stroke-width="${i === 3 ? 1.4 : 0.6}"/>`; } return o + S("M50,20L50,27", 1.4); }
    case "sun": { let o = `<clipPath id="sk${spec.seed}"><rect x="0" y="0" width="100" height="62"/></clipPath><g clip-path="url(#sk${spec.seed})"><circle cx="50" cy="62" r="26" fill="${spot}"/>`; for (let i = 0; i < 24; i++) { const a = Math.PI + (i / 23) * Math.PI; o += S(`M${f(50 + 30 * Math.cos(a))},${f(62 + 30 * Math.sin(a))}L${f(50 + 48 * Math.cos(a))},${f(62 + 48 * Math.sin(a))}`, 0.5); } o += `</g>`; for (let j = 0; j < 9; j++) { const y = 66 + j * 3.6, w = 36 - j * 3.4; o += S(`M${f(50 - w)},${f(y)}L${f(50 + w)},${f(y)}`, 0.7, j % 2 ? ink : spot); } return o + S("M0,62L100,62", 1.0); }
    case "palm": { let o = S("M50,98Q56,70 50,40", 1.3); for (let i = 0; i < 9; i++) { const a = -2.6 + (i / 8) * 2.2; const ex = 50 + 46 * Math.cos(a), ey = 40 + 34 * Math.sin(a) + 18; o += S(`M50,40Q${f(50 + 26 * Math.cos(a))},${f(30 + 18 * Math.sin(a))} ${f(ex)},${f(ey)}`, 0.9); for (let k = 1; k < 9; k++) { const tt = k / 9; const px = 50 + (ex - 50) * tt, py = 40 + (ey - 40) * tt - 8 * Math.sin(tt * Math.PI); o += S(`M${f(px)},${f(py)}l${f(4 * Math.cos(a + 1.2))},${f(6)}`, 0.45, i % 3 ? ink : spot); } } return o + `<circle cx="47" cy="44" r="3" fill="${spot}"/><circle cx="53" cy="45" r="3" fill="${spot}"/>`; }
    case "bell": { let o = S("M30,74Q30,30 50,24Q70,30 70,74L76,80L24,80Z", 1.3) + S("M50,16L50,24", 1.2) + `<circle cx="50" cy="86" r="4" fill="${spot}"/>`; for (let i = 0; i < 7; i++) o += S(`M${f(34 + i * 0.4)},${f(40 + i * 5)}Q50,${f(36 + i * 5)} ${f(66 - i * 0.4)},${f(40 + i * 5)}`, 0.5); for (let i = 1; i < 4; i++) o += S(`M${f(16 - i * 4)},${f(50 + i)}Q${f(10 - i * 4)},60 ${f(16 - i * 4)},${f(70 - i)}`, 0.6, spot) + S(`M${f(84 + i * 4)},${f(50 + i)}Q${f(90 + i * 4)},60 ${f(84 + i * 4)},${f(70 - i)}`, 0.6, spot); return o; }
    case "typhoon": { let o = ""; for (let arm = 0; arm < 3; arm++) { const pts = []; for (let i = 0; i < 160; i++) { const t = i / 160 * 9; const rr = 4 + t * 4.8; pts.push([50 + rr * Math.cos(t + arm * 2.09), 50 + rr * Math.sin(t + arm * 2.09)]); } o += S(poly(pts), 0.8, arm ? ink : spot); } return o + `<circle cx="50" cy="50" r="3.2" fill="none" stroke="${ink}" stroke-width="1"/>`; }
    case "moon": { const p = spec.arrive ? moonPhase(new Date(spec.arrive)) : 0.5; const k = Math.cos(p * 2 * Math.PI); const lit = p < 0.5 ? 1 : -1; const rx = Math.abs(k) * 40; const d = `M50,10A40,40 0 0 ${lit > 0 ? 1 : 0} 50,90A${f(rx)},40 0 0 ${(k > 0) === (lit > 0) ? 0 : 1} 50,10Z`; let o = `<circle cx="50" cy="50" r="40" fill="none" stroke="${ink}" stroke-width="0.8"/><path d="${d}" fill="${spot}"/>`; for (let i = 0; i < 12; i++) o += S(`M8,${12 + i * 7}L92,${12 + i * 7}`, 0.25); return o; }
  }
  return "";
}

// ───────── 齿孔边 ─────────
export function perforated(w, h, tooth = 7.5, gap = 18) {
  // 用路径减去半圆孔：顺时针画边，每隔 gap 挖一个半圆
  let d = `M0,0`;
  const edge = (x0, y0, x1, y1) => { const L = Math.hypot(x1 - x0, y1 - y0), n = Math.round(L / gap), ux = (x1 - x0) / L, uy = (y1 - y0) / L; let s = ""; for (let i = 0; i < n; i++) { const c = (i + 0.5) * (L / n); const ax = x0 + ux * (c - tooth), ay = y0 + uy * (c - tooth), bx = x0 + ux * (c + tooth), by = y0 + uy * (c + tooth); s += `L${f(ax)},${f(ay)}A${tooth},${tooth} 0 0 0 ${f(bx)},${f(by)}`; } return s + `L${x1},${y1}`; };
  d += edge(0, 0, w, 0) + edge(w, 0, w, h) + edge(w, h, 0, h) + edge(0, h, 0, 0) + "Z";
  return d;
}

// ───────── 双联：时间缝 ─────────
// 分割线的齿形由寄出时刻决定（时、分、日的数字决定每段缺口深浅），只有这两半能对上。
export function seamPath(spec, w = W, h = H) {
  const t = spec.send ? new Date(spec.send) : new Date(0);
  const digits = (String(t.getUTCDate()).padStart(2, "0") + String((t.getUTCHours() + 8) % 24).padStart(2, "0") + String(t.getUTCMinutes()).padStart(2, "0")).split("").map(Number);
  const segs = 12, cx = w * 0.5; const pts = [[cx, 0]];
  for (let i = 0; i < segs; i++) {
    const y0 = (i / segs) * h, y1 = ((i + 1) / segs) * h, dgt = digits[i % digits.length];
    const dep = 4 + dgt * 1.6, dir = i % 2 ? 1 : -1;
    pts.push([cx, y0 + (y1 - y0) * 0.25], [cx + dir * dep, y0 + (y1 - y0) * 0.38], [cx + dir * dep, y0 + (y1 - y0) * 0.62], [cx, y0 + (y1 - y0) * 0.75], [cx, y1]);
  }
  return pts;
}

// ───────── 渲染 ─────────
// opts: { half: null|"past"|"future", develop: 0..1（未来那一半的显影）, days: [Date...]（路上的真实日子）,
//         arrived: Date|null（抵达邮戳）, reply: string|null, seam: 0..1（重逢后缝的显色）, ink: 0..1（印刷进度，工坊用）, layers: {ground,motif,numeral,text} }
export function renderStamp(spec, opts = {}) {
  const P = PALETTES[spec.palette] || PALETTES.lamp;
  const r = rng(spec.s2);
  const L = Object.assign({ ground: 1, motif: 1, numeral: 1, text: 1 }, opts.layers || {});
  const id = "s" + spec.seed + (opts.half || "") + (opts.uid || "");
  const ink = P.key, spot = P.spot;
  const [mx, my] = spec.misreg;
  const x0 = IN, y0 = IN;
  // 底纹
  let ground = "";
  const gx = x0, gy = y0, gw = IW, gh = IH;
  if (spec.ground === "guilloche") ground = `<path d="${guilloche(gx + gw / 2, gy + gh * (spec.layout === "horizon" ? 0.32 : 0.46), gw * 0.62, spec.g, 22)}" fill="none" stroke="${spot}" stroke-width="0.3"/>`;
  if (spec.ground === "waves") ground = `<path d="${waveLines(gx, gy, gw, gh, r)}" fill="none" stroke="${spot}" stroke-width="0.5"/>`;
  if (spec.ground === "contour") ground = `<path d="${contour(gx, gy, gw, gh, r)}" fill="none" stroke="${spot}" stroke-width="0.5"/>`;
  if (spec.ground === "hatch") ground = `<path d="${hatch(gx, gy, gw, gh, r, 4.2)}" fill="none" stroke="${spot}" stroke-width="0.45"/>`;
  if (spec.ground === "dots") ground = `<g fill="${spot}">${dots(gx, gy, gw, gh, r)}</g>`;
  // 主体位置
  let mot = "", num = "";
  const M = (s, x, y, rot = 0) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${rot} ${f(s * 50)} ${f(s * 50)}) scale(${f(s)})">${motifSVG(spec.motif, spec, rng(spec.s2 + 7), ink, spot)}</g>`;
  const big = spec.days ?? Math.round(range(rng(spec.s2 + 3), 1, 30));
  const numStr = String(big);
  switch (spec.layout) {
    case "center": mot = M(1.78, x0 + IW / 2 - 89, y0 + IH * 0.42 - 89); break;
    case "horizon": mot = M(2.0, x0 + IW / 2 - 100, y0 + IH * 0.16) + `<path d="M${x0},${f(y0 + IH * 0.62)}L${x0 + IW},${f(y0 + IH * 0.62)}" stroke="${ink}" stroke-width="1"/>`; break;
    case "crop": { const s = 1.78 * spec.crop.s; mot = M(s, x0 + IW / 2 - s * 50 + spec.crop.x * IW, y0 + IH * 0.45 - s * 50 + spec.crop.y * IH, spec.layout === "crop" ? 0 : 0); break; }
    case "numeral": mot = M(0.9, x0 + IW - 104, y0 + 14); break;
    case "repeat": { for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) { const hi = (i + j * 3) === (spec.seed % 12); mot += `<g opacity="${hi ? 1 : 0.9}">${M(0.7, x0 + 10 + i * 82, y0 + 14 + j * 74)}</g>`; if (hi) mot += `<rect x="${f(x0 + 8 + i * 82)}" y="${f(y0 + 12 + j * 74)}" width="74" height="74" fill="none" stroke="${spot}" stroke-width="1.6"/>`; } break; }
  }
  // 面值（路上的天数；没有日期时是艺术编号，标为“号”）
  let numH = spec.layout === "numeral" ? 150 : 34;
  let nsvg = numeralSVG(numStr, { height: numH, weight: spec.layout === "numeral" ? 0.75 : 1.1, color: ink });
  if (spec.layout === "numeral") { const w0 = +(nsvg.match(/viewBox="0 0 ([\d.]+)/) || [0, 100])[1]; if (w0 > IW - 60) { numH = Math.floor(numH * (IW - 60) / w0); nsvg = numeralSVG(numStr, { height: numH, weight: 0.75, color: ink }); } }
  const inner = nsvg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  const vb = nsvg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  const nw = vb ? +vb[1] : 40;
  num = spec.layout === "numeral"
    ? `<g transform="translate(${f(x0 + 14)} ${f(y0 + IH - numH - 70)})">${inner}</g>`
    : `<g transform="translate(${f(x0 + IW - nw - 10)} ${f(y0 + 8)})">${inner}</g>`;
  const unit = spec.days ? "天" : "号";
  // 文字
  const sendStr = spec.send ? fmtDate(spec.send) : "";
  const text = `<g font-family="HAIZ Sans, Noto Sans SC, sans-serif" fill="${ink}">
    <text x="${x0 + 10}" y="${y0 + 20}" font-size="10" letter-spacing="2" font-weight="700">HAIZ POST</text>
    <text x="${spec.layout === "numeral" ? x0 + 16 + nw : x0 + IW - 10}" y="${spec.layout === "numeral" ? y0 + IH - 72 : y0 + 56}" font-size="10" text-anchor="${spec.layout === "numeral" ? "start" : "end"}">${unit}</text>
    <text x="${x0 + 10}" y="${y0 + IH - 14}" font-size="15" font-weight="600">${esc(spec.label)}${spec.title ? "　·　" + esc(spec.title).slice(0, 8) : ""}</text>
    ${sendStr ? `<text x="${x0 + IW - 10}" y="${y0 + IH - 14}" font-size="8.5" text-anchor="end" opacity=".8">实 ${sendStr}</text>` : ""}
  </g>`;
  // 显影：未来那一半，每过一个真实的日子多一圈细线；月相点为真实数据
  let develop = "";
  if (opts.days && opts.days.length) {
    const n = opts.days.length;
    for (let i = 0; i < n; i++) {
      const k = Math.min(1, Math.max(0, (opts.develop ?? 1) * n - i));
      if (k <= 0) continue;
      develop += `<rect x="${f(x0 + 4 + i * 2.2)}" y="${f(y0 + 4 + i * 2.2)}" width="${f(IW - 8 - i * 4.4)}" height="${f(IH - 8 - i * 4.4)}" fill="none" stroke="${spot}" stroke-width="0.7" opacity="${f(0.9 * k)}"/>`;
      const ph = moonPhase(opts.days[i]); const cy = y0 + 30 + i * ((IH - 60) / Math.max(1, n - 1));
      develop += moonDot(x0 + IW - 7, cy, 3.1, ph, ink, k);
    }
  }
  // 抵达邮戳（真实日期）
  let post = "";
  if (opts.arrived) {
    const s = opts.postScale ?? 1;
    post = `<g transform="translate(${W * 0.62} ${H * 0.62}) rotate(-12) scale(${s})" opacity="${opts.postOpacity ?? 0.85}" font-family="HAIZ Sans, Noto Sans SC, sans-serif">
      <circle r="46" fill="none" stroke="${ink}" stroke-width="1.6"/><circle r="38" fill="none" stroke="${ink}" stroke-width="0.6"/>
      <text y="-12" text-anchor="middle" font-size="10" letter-spacing="3" fill="${ink}">抵 达</text>
      <text y="6" text-anchor="middle" font-size="13" font-weight="700" fill="${ink}">${fmtDate(opts.arrived)}</text>
      <text y="22" text-anchor="middle" font-size="8" fill="${ink}">实 · HAIZ</text>
      <path d="M-120,-4L-50,-4M-120,4L-50,4M50,-4L120,4M50,4L120,12" stroke="${ink}" stroke-width="1"/></g>`;
  }
  let reply = "";
  if (opts.reply) reply = `<text x="${W * 0.75}" y="${H * 0.36}" text-anchor="middle" font-family="HAIZ Sans, Noto Sans SC, sans-serif" font-size="30" font-weight="${opts.replyWeight ?? 700}" fill="${ink}" transform="rotate(-6 ${W * 0.75} ${H * 0.36})" opacity="${opts.replyOpacity ?? 1}">${esc(opts.reply)}</text>`;
  const prog = opts.ink ?? 1;
  const art = `
    ${opts.noPaper ? "" : `<rect x="0" y="0" width="${W}" height="${H}" fill="${P.paper}"/>
    <rect x="${x0}" y="${y0}" width="${IW}" height="${IH}" fill="none" stroke="${ink}" stroke-width="0.8"/>`}
    <clipPath id="${id}c"><rect x="${x0 + 1}" y="${y0 + 1}" width="${IW - 2}" height="${IH - 2}"/></clipPath>
    <g clip-path="url(#${id}c)">
      <g style="mix-blend-mode:multiply" transform="translate(${mx} ${my})" opacity="${L.ground * prog}">${ground}</g>
      <g opacity="${L.motif}">${mot}</g>
      ${develop}
    </g>
    <g opacity="${L.numeral}">${num}</g>
    <g opacity="${L.text}">${text}</g>
    ${post}${reply}`;
  // 齿孔与双联裁切
  let clip = `<path d="${perforated(W, H)}"/>`;
  if (opts.half) {
    const sp = seamPath(spec);
    const left = [[0, 0], ...sp, [0, H]], right = [[W, 0], ...sp, [W, H]];
    clip = `<path d="${perforated(W, H)}" clip-path="url(#${id}h)"/>`;
    const shape = opts.half === "past" ? left : right;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${opts.width || W}" height="${f((opts.width || W) * H / W)}" style="overflow:visible">
      <defs><clipPath id="${id}h"><path d="${poly(shape, true)}"/></clipPath><clipPath id="${id}p"><path d="${perforated(W, H)}"/></clipPath></defs>
      <g clip-path="url(#${id}h)"><g clip-path="url(#${id}p)">${art}</g></g>
      ${opts.seamLine ? `<path d="${poly(seamPath(spec))}" fill="none" stroke="var(--lamp, #e2862a)" stroke-width="${opts.seamLine}" />` : ""}
    </svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${opts.width || W}" height="${f((opts.width || W) * H / W)}" style="overflow:visible">
    <defs><clipPath id="${id}p"><path d="${perforated(W, H)}"/></clipPath></defs>
    <g clip-path="url(#${id}p)">${art}
    ${opts.seam ? `<path d="${poly(seamPath(spec))}" fill="none" stroke="${ink}" stroke-width="0.8" stroke-dasharray="2 2" opacity="${opts.seam}"/>` : ""}</g>
  </svg>`;
}
function moonDot(cx, cy, r, p, ink, o = 1) {
  const k = Math.cos(p * 2 * Math.PI); const lit = p < 0.5;
  const d = `M${cx},${cy - r}A${r},${r} 0 0 ${lit ? 1 : 0} ${cx},${cy + r}A${f(Math.abs(k) * r)},${r} 0 0 ${(k > 0) === lit ? 0 : 1} ${cx},${cy - r}Z`;
  return `<g opacity="${f(o)}"><circle cx="${cx}" cy="${f(cy)}" r="${r}" fill="none" stroke="${ink}" stroke-width="0.5"/><path d="${d}" fill="${ink}"/></g>`;
}
export function fmtDate(iso) { const d = new Date(iso); const l = new Date(d.getTime() + 8 * 3600e3); return `${l.getUTCFullYear()}.${String(l.getUTCMonth() + 1).padStart(2, "0")}.${String(l.getUTCDate()).padStart(2, "0")}`; }
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
export const STAMP_W = W, STAMP_H = H;
