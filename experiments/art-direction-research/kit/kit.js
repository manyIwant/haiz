// HAIZ · 「下文」验证样本共用小工具。只为验证艺术方向，不是正式 App 代码。
// 包含：三点标、时数字、弹簧、三拍声音与触感、海口日光。

export const SVGNS = "http://www.w3.org/2000/svg";
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = {
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  in: (t) => t * t * t,
  pre: (t) => Math.sin((t * Math.PI) / 2) ** 2,
};

// 临界阻尼偏欠一点的弹簧，返回 0→1 的位移（可过冲）。
export function spring(t, { stiffness = 180, damping = 16, mass = 1 } = {}) {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
  }
  return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
}

// 三拍：预 → 动 → 续。给一个 0..total 的时间，返回各拍进度。
export const BEAT = { pre: 0.09, move: 0.18, land: 0.42 };
export function beats(t) {
  const a = BEAT.pre, b = a + BEAT.move;
  return {
    pre: clamp(t / BEAT.pre),
    move: clamp((t - a) / BEAT.move),
    land: t <= b ? 0 : spring(t - b, { stiffness: 210, damping: 15 }),
    phase: t < a ? "pre" : t < b ? "move" : "land",
  };
}

// ───────── 三点标（氵） ─────────
// 两点 + 一提。提的方向就是“下文”的方向。
export const MARK = {
  d1: { x: 8.2, y: 4.6, r: 2.05 },
  d2: { x: 5.2, y: 11.4, r: 2.25 },
  tick: { x0: 3.4, y0: 20.6, x1: 11.6, y1: 15.2 },
};
export function tickPath(len = 1, width = 1, ext = 0) {
  // 锥形的“提”：起笔粗、收笔尖；ext 让它向右上方延伸（指向下文）。
  const { x0, y0, x1, y1 } = MARK.tick;
  const dx = x1 - x0, dy = y1 - y0;
  const L = Math.hypot(dx, dy);
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const ex = x0 + ux * (L * len + ext), ey = y0 + uy * (L * len + ext);
  const w = 2.35 * width;
  return `M${(x0 + nx * w).toFixed(2)},${(y0 + ny * w).toFixed(2)} Q${(x0 - ux * w * 1.1).toFixed(2)},${(y0 - uy * w * 1.1).toFixed(2)} ${(x0 - nx * w).toFixed(2)},${(y0 - ny * w).toFixed(2)} L${ex.toFixed(2)},${ey.toFixed(2)} Z`;
}
export function makeMark(size = 24, { color = "currentColor" } = {}) {
  const svg = document.createElementNS(SVGNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.style.overflow = "visible";
  const c1 = document.createElementNS(SVGNS, "circle");
  const c2 = document.createElementNS(SVGNS, "circle");
  const tk = document.createElementNS(SVGNS, "path");
  for (const el of [c1, c2, tk]) el.setAttribute("fill", color), svg.appendChild(el);
  const api = {
    el: svg,
    // s: {k1,k2,kt 缩放; o1,o2,ot 偏移; len 提的长度; ext 延伸; w 粗细}
    set(s = {}) {
      const { d1, d2 } = MARK;
      c1.setAttribute("cx", d1.x + (s.o1x || 0)); c1.setAttribute("cy", d1.y + (s.o1y || 0));
      c1.setAttribute("r", d1.r * (s.k1 ?? 1));
      c2.setAttribute("cx", d2.x + (s.o2x || 0)); c2.setAttribute("cy", d2.y + (s.o2y || 0));
      c2.setAttribute("r", d2.r * (s.k2 ?? 1));
      tk.setAttribute("d", tickPath(s.len ?? 1, s.w ?? 1, s.ext ?? 0));
      tk.setAttribute("transform", `translate(${s.otx || 0} ${s.oty || 0})`);
      return api;
    },
    // 三拍签名动作在时间 t（秒）时的姿态
    signature(t) {
      const b = beats(t);
      const p = ease.pre(b.pre);
      const m1 = ease.inOut(clamp(b.move * 1.6));
      const m2 = ease.inOut(clamp(b.move * 1.6 - 0.3));
      const m3 = ease.inOut(clamp(b.move * 1.6 - 0.6));
      const back = 1 - b.land; // 续：延伸后回弹
      return api.set({
        k1: 1 - 0.18 * p + 0.28 * Math.sin(m1 * Math.PI),
        k2: 1 - 0.18 * p + 0.26 * Math.sin(m2 * Math.PI),
        o1x: -0.8 * p, o1y: 0.9 * p - 1.4 * Math.sin(m1 * Math.PI),
        o2x: -0.6 * p, o2y: 0.7 * p - 1.2 * Math.sin(m2 * Math.PI),
        len: 1 - 0.25 * p + 0.25 * m3,
        ext: m3 * 7 * back + 0.0,
        w: 1 - 0.1 * p,
      });
    },
  };
  return api.set();
}

// ───────── 时数字 ─────────
// 6×10 网格上的折线数字。切角而非圆角；笔画粗细跟随“字重态”。
export const DIGITS = {
  0: [[1.3, 0], [4.7, 0], [6, 1.3], [6, 8.7], [4.7, 10], [1.3, 10], [0, 8.7], [0, 1.3], [1.3, 0]],
  1: [[1.2, 2.2], [3.6, 0], [3.6, 10]],
  2: [[0, 1.6], [1.4, 0], [4.6, 0], [6, 1.4], [6, 3.6], [0, 10], [6.2, 10]],
  3: [[0.2, 0], [6, 0], [2.6, 4.3], [4.7, 4.3], [6, 5.6], [6, 8.7], [4.7, 10], [1.3, 10], [0, 8.6]],
  4: [[4.6, 10], [4.6, 0], [0, 7], [6.2, 7]],
  5: [[5.8, 0], [0.7, 0], [0.3, 4.6], [4.7, 4.3], [6, 5.6], [6, 8.7], [4.7, 10], [1.3, 10], [0, 8.6]],
  6: [[5.2, 0], [1.4, 4.4], [0, 6.4], [0, 8.7], [1.3, 10], [4.7, 10], [6, 8.7], [6, 6.3], [4.7, 5], [1.3, 5], [0.3, 6.1]],
  7: [[0, 0], [6, 0], [2, 10]],
  8: [[1.4, 4.7], [0.5, 3.8], [0.5, 1.1], [1.6, 0], [4.4, 0], [5.5, 1.1], [5.5, 3.8], [4.6, 4.7], [1.3, 5.2], [0, 6.5], [0, 8.7], [1.3, 10], [4.7, 10], [6, 8.7], [6, 6.5], [4.7, 5.2], [1.4, 4.7]],
  9: [[0.8, 10], [4.6, 5.6], [6, 3.6], [6, 1.3], [4.7, 0], [1.3, 0], [0, 1.3], [0, 3.7], [1.3, 5], [4.7, 5], [5.7, 3.9]],
};
function resample(pts, n) {
  const seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(d); total += d;
  }
  const out = [];
  for (let k = 0; k < n; k++) {
    let target = (total * k) / (n - 1), i = 0;
    while (i < seg.length - 1 && target > seg[i]) target -= seg[i++];
    const t = seg[i] ? target / seg[i] : 0;
    out.push([lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t)]);
  }
  return out;
}
const N = 64;
const DIGIT_PTS = Object.fromEntries(Object.entries(DIGITS).map(([k, v]) => [k, resample(v, N)]));
// 数字 a→b 形变到 t 的路径。中途略“收拢”（预），然后展开（动），末端用弹簧落定（续）。
export function digitPath(a, b, t = 1, { x = 0, y = 0, s = 10 } = {}) {
  const A = DIGIT_PTS[a] ?? DIGIT_PTS[0], B = DIGIT_PTS[b] ?? DIGIT_PTS[0];
  const k = t >= 1 ? 1 : spring(t * 0.69, { stiffness: 230, damping: 17 });
  const pinch = Math.sin(clamp(t * 1.4) * Math.PI) * 0.12;
  let d = "";
  for (let i = 0; i < N; i++) {
    let px = lerp(A[i][0], B[i][0], k), py = lerp(A[i][1], B[i][1], k);
    px = lerp(px, 3, pinch); py = lerp(py, 5, pinch);
    d += (i ? "L" : "M") + (x + (px * s) / 10).toFixed(2) + "," + (y + (py * s) / 10).toFixed(2);
  }
  return d;
}
// 生成一串数字的 SVG（含冒号），w 为笔画粗细（字重态）。
export function numeralSVG(str, { height = 80, weight = 1.6, color = "currentColor", gap = 0.42, prev = null, t = 1 } = {}) {
  const s = height; // 10 单位 = height
  const unit = s / 10;
  let x = weight * unit, parts = [];
  const chars = [...str];
  const pchars = prev ? [...prev] : chars;
  chars.forEach((ch, i) => {
    if (ch === ":") {
      parts.push(`<circle cx="${x + unit * 0.8}" cy="${s * 0.34 + weight * unit}" r="${weight * unit * 0.62}" fill="${color}"/><circle cx="${x + unit * 0.8}" cy="${s * 0.78 + weight * unit}" r="${weight * unit * 0.62}" fill="${color}"/>`);
      x += unit * 2.4;
      return;
    }
    const from = /\d/.test(pchars[i] ?? "") ? pchars[i] : ch;
    parts.push(`<path d="${digitPath(from, ch, from === ch ? 1 : t, { x, y: weight * unit, s })}" fill="none" stroke="${color}" stroke-width="${weight * unit}" stroke-linejoin="bevel" stroke-linecap="butt"/>`);
    x += unit * 6 + unit * 10 * gap;
  });
  const w = x - unit * 10 * gap + weight * unit;
  return `<svg viewBox="0 0 ${w.toFixed(1)} ${(s + weight * unit * 2).toFixed(1)}" height="${height + weight * unit * 2}" width="${w.toFixed(1)}" aria-label="${str}">${parts.join("")}</svg>`;
}

// ───────── 声音：三拍 tick-tick-tok ─────────
let ac = null;
function ctx() {
  if (!ac) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ac = new C();
  }
  if (ac.state === "suspended") ac.resume();
  return ac;
}
function blip(when, freq, dur, gain, type = "sine", bend = 0) {
  const a = ctx(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter();
  o.type = type;
  o.frequency.setValueAtTime(freq, when);
  if (bend) o.frequency.exponentialRampToValueAtTime(freq * bend, when + dur);
  f.type = "lowpass"; f.frequency.value = 3200;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(gain, when + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  o.connect(f).connect(g).connect(a.destination);
  o.start(when); o.stop(when + dur + 0.02);
}
export const sound = {
  enabled: true,
  // 预：极轻的 tick；动：第二个 tick；续：木质 tok（落定）
  three() {
    const a = ctx(); if (!a || !sound.enabled) return;
    const t = a.currentTime + 0.01;
    blip(t, 2400, 0.03, 0.05, "triangle");
    blip(t + BEAT.pre, 2900, 0.03, 0.06, "triangle");
    blip(t + BEAT.pre + BEAT.move, 420, 0.16, 0.22, "sine", 0.6);
    blip(t + BEAT.pre + BEAT.move, 1260, 0.05, 0.05, "triangle", 0.8);
  },
  // 长按蓄力：随进度升高的气声
  swell: null,
  startSwell() {
    const a = ctx(); if (!a || !sound.enabled) return;
    const len = a.sampleRate * 2, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = a.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = a.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 6; f.frequency.value = 300;
    const g = a.createGain(); g.gain.value = 0;
    src.connect(f).connect(g).connect(a.destination); src.start();
    sound.swell = { src, f, g };
  },
  setSwell(p) {
    if (!sound.swell) return;
    const a = ctx();
    sound.swell.f.frequency.setTargetAtTime(300 + p * 1800, a.currentTime, 0.03);
    sound.swell.g.gain.setTargetAtTime(0.02 + p * 0.07, a.currentTime, 0.03);
  },
  stopSwell() {
    if (!sound.swell) return;
    const s = sound.swell, a = ctx();
    s.g.gain.setTargetAtTime(0, a.currentTime, 0.05);
    setTimeout(() => s.src.stop(), 300);
    sound.swell = null;
  },
  // 下课铃动机：两个音（不是电子铃）
  bell() {
    const a = ctx(); if (!a || !sound.enabled) return;
    const t = a.currentTime + 0.01;
    blip(t, 784, 0.9, 0.08, "sine"); blip(t, 1568, 0.5, 0.02, "sine");
    blip(t + 0.32, 988, 1.2, 0.08, "sine"); blip(t + 0.32, 1976, 0.6, 0.02, "sine");
  },
  soft() { const a = ctx(); if (!a || !sound.enabled) return; blip(a.currentTime + 0.01, 1800, 0.04, 0.03, "triangle"); },
};
export const haptic = {
  three() { navigator.vibrate?.([6, 84, 6, 174, 18]); },
  light() { navigator.vibrate?.(6); },
};

// ───────── 海口日光 ─────────
// 海口：北纬 20.04°，东经 110.34°，UTC+8。
export function sunElevation(date = new Date(), lat = 20.04, lon = 110.34) {
  const rad = Math.PI / 180;
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const day = (date.getTime() - start) / 864e5;
  const g = (2 * Math.PI / 365) * (day - 1);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const utcMin = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const tst = utcMin + eqt + 4 * lon;
  const ha = (tst / 4 - 180) * rad;
  const cosZ = Math.sin(lat * rad) * Math.sin(decl) + Math.cos(lat * rad) * Math.cos(decl) * Math.cos(ha);
  const elev = 90 - Math.acos(clamp(cosZ, -1, 1)) / rad;
  return { elev, ha: ha / rad };
}
// 太阳高度 → 纸的颜色与光的方向
export function paperLight(date) {
  const { elev, ha } = sunElevation(date);
  const day = clamp((elev + 6) / 18);       // -6°..12°：晨昏过渡
  const noon = clamp(elev / 70);
  const warm = clamp(1 - Math.abs(elev - 6) / 14) * day; // 低太阳更暖
  const night = [15, 16, 14], noonC = [246, 245, 240], warmC = [244, 231, 210];
  const mix = (a, b, t) => a.map((v, i) => Math.round(lerp(v, b[i], t)));
  const base = mix(noonC, warmC, warm * (1 - noon));
  const col = mix(night, base, day);
  return { elev, ha, day, warm, rgb: `rgb(${col.join(",")})`, angle: 90 + clamp(ha, -90, 90), night: day < 0.5 };
}
