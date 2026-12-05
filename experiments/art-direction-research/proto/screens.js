// 「下文」App 关键屏与动态分镜原型。每个流程是一个确定性的时间线 set(t)，
// 所以分镜帧就是真实动画在某一时刻的截图。只是验证样本，不是正式 App 代码。
import { makeMark, numeralSVG, spring, clamp, lerp, ease, beats, sound, haptic, BEAT } from "../kit/kit.js";

const P = (t, a, b) => clamp((t - a) / (b - a)); // 区间进度
function el(tag, cls = "", style = {}, html = "", parent = null) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  Object.assign(e.style, style);
  if (html) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
}
function chars(text, parent, cls = "ch") {
  return [...text].map((c) => el("span", cls, {}, c === " " ? "&nbsp;" : c, parent));
}
function phone(root, { nav = null, time = "15:20", dark = false } = {}) {
  const ph = el("div", "phone", {}, "", root);
  if (dark) ph.style.background = "#0d0e0c", ph.style.color = "#ecebe5";
  el("div", "status", {}, `<span>${time}</span><span class="sys"><b></b><i></i></span>`, ph);
  if (nav) {
    const n = el("div", "nav", {}, "", ph);
    for (const k of ["今天", "课程", "一卷", "我"]) el("span", k === nav ? "on" : "", {}, k, n);
  }
  el("div", "homebar", dark ? { background: "#ecebe5" } : {}, "", ph);
  return ph;
}
const at = (x, y, extra = {}) => ({ left: x + "px", top: y + "px", ...extra });
function relRect(node, ph) {
  const a = node.getBoundingClientRect(), b = ph.getBoundingClientRect();
  return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height };
}
function finger(ph) {
  const f = el("div", "abs", { width: "46px", height: "46px", borderRadius: "50%", background: "rgba(128,128,124,.22)", border: "1px solid rgba(128,128,124,.45)", opacity: 0, zIndex: 40, pointerEvents: "none", transform: "translate(-50%,-50%)" }, "", ph);
  return {
    at(x, y, o = 1, s = 1) { f.style.left = x + "px"; f.style.top = y + "px"; f.style.opacity = o; f.style.transform = `translate(-50%,-50%) scale(${s})`; },
    hide() { f.style.opacity = 0; },
  };
}

// ───────────────────────── 今天（首页） ─────────────────────────
export function home(root) {
  const ph = phone(root, { nav: "今天" });
  el("div", "meta abs", at(24, 92), "周六 12 月 5 日　·　到家第 3 小时", ph);
  const mk = makeMark(26, { color: "var(--ink)" }); mk.el.style.position = "absolute"; mk.el.style.right = "24px"; mk.el.style.top = "86px"; ph.appendChild(mk.el);
  const lab = el("div", "label abs", at(24, 140), "<span class='lamp'>⟋</span>&nbsp;下一件事", ph);
  const hero = el("div", "abs", at(22, 162, { fontSize: "48px", lineHeight: "1.08", letterSpacing: "-.01em", width: "350px" }), "", ph);
  const hc = chars("物理实验报告", hero);
  const sent = el("div", "abs", at(24, 228, { fontSize: "15px", lineHeight: "1.6", color: "var(--ink-2)", width: "330px" }), "返校前写完。周一第一节，交给王老师。", ph);
  const num = el("div", "abs lamp", at(20, 284), "", ph);
  const numCap = el("div", "meta abs", at(24, 372), "距周日 18:30 返校　<span style='opacity:.7'>时 : 分</span>", ph);
  // 返校前
  el("div", "label abs", at(24, 426), "返校前", ph);
  el("div", "hair", { left: "24px", right: "24px", top: "450px" }, "", ph);
  const rows = [
    ["今晚", "整理错题本", 400],
    ["周日 10:00", "数学周末卷 · 第 3 套", 400],
    ["周日 18:30", "返校 · 晚修照常", 660],
  ].map(([t, x, w], i) => {
    const r = el("div", "row", { top: 466 + i * 42 + "px" }, `<span class="t">${t}</span><span class="x" style="font-weight:${w}">${x}</span>`, ph);
    return r;
  });
  // 收件提示（候选：细字重）
  el("div", "hair", { left: "24px", right: "24px", top: "604px" }, "", ph);
  const inMark = makeMark(16, { color: "var(--ink-2)" }); Object.assign(inMark.el.style, { position: "absolute", left: "24px", top: "626px" }); ph.appendChild(inMark.el);
  const intake = el("div", "abs", at(52, 622, { fontSize: "17px", fontWeight: 230, width: "300px" }), "王老师在家长群说了 4 件事", ph);
  el("div", "hint abs", at(52, 650), "还没确认　·　点开看看", ph);
  // 这周在学校：被压缩的过去
  const strata = el("div", "abs", at(24, 690, { width: "342px", height: "60px" }), "", ph);
  el("div", "tag abs", at(0, 0), "这周在学校", strata);
  const days = ["一", "二", "三", "四", "五"].map((d, i) => {
    const line = el("div", "abs", { left: "0", right: "0", height: "1px", background: "var(--ink)", opacity: 0.12 + i * 0.03 }, "", strata);
    const lb = el("div", "tag abs", { right: "0" }, d, strata);
    return { line, lb };
  });
  function set(t) {
    // 进场：字重从候选（细）落到确定（粗），字距收紧；数字从 00:00 形变到 27:10；过去被压缩
    const a = P(t, 0.1, 1.3);
    const w = lerp(200, 650, ease.out(a));
    hc.forEach((c, i) => {
      const k = clamp(a * 1.3 - i * 0.05);
      c.style.fontWeight = Math.round(lerp(200, 650, ease.out(k)));
      c.style.opacity = 0.25 + 0.75 * k;
    });
    hero.style.letterSpacing = lerp(0.06, -0.01, ease.out(a)) + "em";
    const n = P(t, 0.5, 1.6);
    const digs = n <= 0 ? "00:00" : "27:10";
    num.innerHTML = numeralSVG(digs, { height: 64, weight: lerp(0.5, 1.15, ease.out(n)), prev: "00:00", t: n, color: "var(--lamp)" });
    sent.style.opacity = P(t, 0.6, 1.2);
    numCap.style.opacity = P(t, 1.0, 1.5);
    rows.forEach((r, i) => { const k = P(t, 0.9 + i * 0.08, 1.5 + i * 0.08); r.style.opacity = k; r.style.transform = `translateY(${(1 - ease.out(k)) * 10}px)`; });
    intake.style.opacity = 0.3 + 0.7 * P(t, 1.2, 1.7);
    const c = spring(P(t, 0.8, 2.6) * 1.6, { stiffness: 140, damping: 14 });
    days.forEach((d, i) => {
      const y = 22 + i * lerp(9, 6.5, c) + (1 - c) * i * 4;
      d.line.style.top = y + "px"; d.lb.style.top = y - 6 + "px"; d.lb.style.opacity = (i === 0 || i === 4) ? 0.9 : (1 - c);
    });
    mk.signature(clamp(t - 1.7, 0, 1));
    inMark.set({ k1: 0.9 + 0.1 * Math.sin(t * 2.2), k2: 0.9 + 0.1 * Math.sin(t * 2.2 - 0.8), len: 0.85 + 0.15 * Math.sin(t * 2.2 - 1.6) });
    lab.style.opacity = P(t, 0, 0.4);
  }
  return { set, duration: 3.2, ph };
}

// ─────────────────── 智能收件：分句 → 候选 → 长按确认 → 落位 ───────────────────
const MSG = "各位家长好：1.周日返校请带齐物理实验报告，周一第一节课收；2.下周三下午体检，具体时间另行通知；3.月考定于12月15日至16日，请提醒孩子复习；4.周日18:30前到校，晚修照常。";
// 演示用的分句边界概率（Intelligence 模型会给出每个字之后“新单元开始”的概率；这里是手工示例值）
const UNITS = [
  { s: "各位家长好：", kind: "greet" },
  { s: "1.周日返校请带齐物理实验报告，周一第一节课收；", p: 0.97, title: "物理实验报告", when: "周一第一节前交　·　返校前写完", tag: "作业 · 王老师", slot: 0.86 },
  { s: "2.下周三下午体检，具体时间另行通知；", p: 0.93, title: "体检", when: "下周三下午　·　具体时间另行通知", tag: "活动 · 时间未定", fog: true },
  { s: "3.月考定于12月15日至16日，请提醒孩子复习；", p: 0.95, title: "月考", when: "12 月 15 日 — 16 日", tag: "考试 · 学校", far: true },
  { s: "4.周日18:30前到校，晚修照常。", p: 0.89, title: "周日 18:30 前到校", when: "晚修照常", tag: "到校 · 学校", slot: 0.62 },
];
export function intake(root) {
  const ph = phone(root, { nav: null, time: "15:24" });
  el("div", "meta abs", at(24, 92), "收件　·　家长群转发", ph);
  const done = el("div", "abs", at(326, 90, { fontSize: "15px", fontWeight: 600 }), "完成", ph);
  const src = el("div", "tag abs", at(24, 128), "王老师　周六 14:52", ph);
  // 原文段落
  const para = el("div", "abs", at(24, 152, { width: "342px", fontSize: "17px", lineHeight: "1.75", fontWeight: 400 }), "", ph);
  const unitSpans = UNITS.map((u) => { const g = el("span", "", {}, "", para); return chars(u.s, g); });
  const seams = UNITS.slice(1).map(() => el("div", "abs", { width: "1.5px", background: "var(--lamp)", opacity: 0, zIndex: 3, transformOrigin: "50% 50%" }, "", ph));
  // 候选列表
  const list = el("div", "abs", at(0, 0, { width: "390px" }), "", ph);
  const rowsY = [148, 262, 376, 490];
  const cands = UNITS.slice(1).map((u, i) => {
    const r = el("div", "abs", at(24, rowsY[i], { width: "342px", height: "104px" }), "", list);
    const quote = el("div", "abs", at(0, 0, { fontSize: "12px", lineHeight: "1.5", color: "var(--ink-3)", width: "300px", whiteSpace: "nowrap", overflow: "visible" }), "", r);
    const qs = chars(u.s.replace(/^\d\./, ""), quote);
    const title = el("div", "abs", at(0, 22, { fontSize: "26px", fontWeight: 230, letterSpacing: ".04em", whiteSpace: "nowrap" }), u.title, r);
    const when = el("div", "abs", at(0, 62, { fontSize: "13px", color: "var(--ink-2)", fontWeight: u.fog ? 300 : 400 }), u.when, r);
    const tag = el("div", "tag abs", at(0, 84), u.tag, r);
    const m = makeMark(18, { color: "var(--ink-3)" }); Object.assign(m.el.style, { position: "absolute", right: "0", top: "28px" }); r.appendChild(m.el);
    if (u.fog) title.style.filter = "blur(0.4px)", title.style.color = "var(--ink-2)";
    return { r, quote, qs, title, when, tag, m, u };
  });
  // 去处：返校前的时间带
  const strip = el("div", "abs", at(24, 640, { width: "342px", height: "120px" }), "", ph);
  el("div", "label abs", at(0, 0), "它们会去哪里", strip);
  const base = el("div", "abs", { left: 0, right: 0, top: "74px", height: "1px", background: "var(--ink)", opacity: 0.35 }, "", strip);
  const ticks = [["现在", 0], ["周日", 0.36], ["18:30 返校", 0.62], ["周一 08:00", 0.86]].map(([s, x]) => {
    el("div", "abs", { left: x * 342 + "px", top: "68px", width: "1px", height: "13px", background: "var(--ink)", opacity: 0.5 }, "", strip);
    return el("div", "tag abs", { left: x * 342 + "px", top: "86px", transform: x > 0.8 ? "translateX(-70%)" : "none" }, s, strip);
  });
  const wall = el("div", "abs", { left: 0.86 * 342 + "px", top: "40px", width: "2px", height: "42px", background: "var(--ink)" }, "", strip); // 墙：截止
  const slotFill = el("div", "abs", { left: "0", top: "60px", height: "8px", width: 0.86 * 342 + "px", border: "1px solid var(--ink)", borderRight: "none", opacity: 0, borderRadius: "1px" }, "", strip); // 槽：可以做的窗口
  const landed = el("div", "abs", { left: "0", top: "36px", fontSize: "13px", fontWeight: 650, whiteSpace: "nowrap", opacity: 0 }, "物理实验报告", strip);
  const back = el("div", "abs", { left: 0.62 * 342 + "px", top: "36px", fontSize: "13px", fontWeight: 230, whiteSpace: "nowrap", transform: "translateX(-50%)", opacity: 0 }, "到校", strip);
  el("div", "hint abs", at(24, 778), "长按：确认　·　左滑：不是事　·　点：先放着", ph);
  // 飞行物与下文线
  const flyer = el("div", "abs", { fontSize: "26px", whiteSpace: "nowrap", zIndex: 10, opacity: 0, transformOrigin: "0 0" }, "物理实验报告", ph);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  Object.assign(svg.style, { position: "absolute", left: 0, top: 0, width: "390px", height: "844px", pointerEvents: "none", zIndex: 9, overflow: "visible" });
  svg.setAttribute("viewBox", "0 0 390 844");
  const curve = document.createElementNS(svg.namespaceURI, "path");
  curve.setAttribute("fill", "none"); curve.setAttribute("stroke", "var(--lamp)"); curve.setAttribute("stroke-width", "1.2");
  const tickEnd = document.createElementNS(svg.namespaceURI, "path");
  tickEnd.setAttribute("fill", "none"); tickEnd.setAttribute("stroke", "var(--lamp)"); tickEnd.setAttribute("stroke-width", "1.6"); tickEnd.setAttribute("stroke-linecap", "round");
  svg.append(curve, tickEnd); ph.appendChild(svg);
  const fg = finger(ph);

  // 量布局：原文每个字的位置（段落态）与引用行每个字的位置（列表态）
  let geo = null;
  function measure() {
    list.style.opacity = 1;
    const pr = unitSpans.map((g) => g.map((c) => relRect(c, ph)));
    const lr = cands.map((c) => c.qs.map((q) => relRect(q, ph)));
    geo = { pr, lr };
  }
  // 起点与终点
  const A = { x: 24, y: rowsY[0] + 22 }, B = { x: 24 + 0.86 * 342 - 92, y: 640 + 36 };
  const bez = (t) => {
    const c1 = { x: A.x + 250, y: A.y + 60 }, c2 = { x: B.x + 120, y: B.y - 220 };
    const u = 1 - t;
    return { x: u * u * u * A.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * B.x, y: u * u * u * A.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * B.y };
  };
  curve.setAttribute("d", `M${A.x + 2},${A.y + 30} C${A.x + 250},${A.y + 90} ${B.x + 120},${B.y - 190} ${B.x + 4},${B.y + 18}`);
  const CL = Math.ceil(curve.getTotalLength ? (ph.isConnected ? curve.getTotalLength() : 900) : 900) + 4; curve.style.strokeDasharray = CL + " " + CL; curve.style.strokeDashoffset = CL; tickEnd.setAttribute("d", `M${B.x - 2},${B.y + 24} L${B.x + 8},${B.y + 15}`); tickEnd.style.opacity = 0;

  let played = {};
  function set(t, live = false) {
    if (!geo) measure();
    // 0 原文出现
    const appear = P(t, 0, 0.6);
    para.style.opacity = appear;
    // 1 分句：缝隙按概率张开
    const sp = P(t, 0.8, 1.9);
    unitSpans.forEach((g, ui) => {
      const u = UNITS[ui];
      g.forEach((c, ci) => {
        if (u.kind === "greet") { c.style.fontWeight = Math.round(lerp(400, 200, sp)); c.style.color = sp > 0 ? `color-mix(in srgb, var(--ink) ${100 - sp * 60}%, transparent)` : ""; }
        const last = ci === g.length - 1;
        c.style.marginRight = last && ui < UNITS.length - 1 ? (UNITS[ui + 1].p || 0.6) * 14 * ease.out(sp) + "px" : "0px";
      });
    });
    seams.forEach((s, i) => {
      const g = unitSpans[i]; const r = relRect(g[g.length - 1], ph);
      const k = Math.sin(clamp((sp - i * 0.08) * 1.2) * Math.PI);
      s.style.left = r.x + r.w + 1 + "px"; s.style.top = r.y + 2 + "px"; s.style.height = (r.h - 4) * (UNITS[i + 1].p) + "px";
      s.style.opacity = k * UNITS[i + 1].p;
    });
    // 2 重排：原文的字飞到各条候选的引用行
    const rf = P(t, 2.1, 3.3);
    const showList = t >= 2.1;
    cands.forEach((c, i) => {
      c.qs.forEach((q) => (q.style.opacity = rf >= 1 ? 1 : 0));
      const k = P(t, 2.7 + i * 0.12, 3.5 + i * 0.12);
      c.title.style.opacity = k; c.when.style.opacity = k; c.tag.style.opacity = k; c.m.el.style.opacity = k;
      c.title.style.transform = `translateY(${(1 - ease.out(k)) * 8}px)`;
    });
    unitSpans.forEach((g, ui) => {
      g.forEach((c, ci) => {
        if (!showList || rf >= 1) { c.style.transform = ""; c.style.visibility = rf >= 1 ? "hidden" : "visible"; return; }
        c.style.visibility = "visible";
        if (ui === 0) { c.style.opacity = 1 - rf; return; }
        const cand = cands[ui - 1];
        const off = UNITS[ui].s.match(/^\d\./) ? 2 : 0;
        const from = geo.pr[ui][ci], to = geo.lr[ui - 1][ci - off];
        if (!to) { c.style.opacity = 1 - rf * 2; return; }
        const k = ease.inOut(clamp(rf * 1.15 - ui * 0.04));
        const s = lerp(1, to.h / from.h, k);
        c.style.transform = `translate(${(to.x - from.x) * k}px, ${(to.y - from.y) * k}px) scale(${s})`;
        c.style.transformOrigin = "0 0";
        c.style.color = `color-mix(in srgb, var(--ink) ${100 - k * 50}%, var(--paper))`;
      });
    });
    para.style.opacity = rf >= 1 ? 0 : appear;
    list.style.visibility = showList ? "visible" : "hidden";
    // 3 长按确认第一条：字重增长、字距收紧、三点依次亮
    const c0 = cands[0];
    const hold = P(t, 3.9, 5.3);
    if (t > 3.7 && t < 5.5) fg.at(300, rowsY[0] + 52, P(t, 3.7, 3.9) * (1 - P(t, 5.35, 5.5)), 1 - 0.1 * hold); else fg.hide();
    c0.title.style.fontWeight = Math.round(lerp(230, 720, ease.inOut(hold)));
    c0.title.style.letterSpacing = lerp(0.04, -0.01, hold) + "em";
    c0.m.set({ k1: 1 + 0.25 * P(hold, 0, 0.33), k2: 1 + 0.25 * P(hold, 0.33, 0.66), len: 1 + 0.2 * P(hold, 0.66, 1), ext: 0 });
    c0.m.el.style.color = hold > 0.98 ? "var(--lamp)" : "";
    c0.m.el.querySelectorAll("*").forEach((n, j) => n.setAttribute("fill", hold > j / 3 + 0.01 ? "var(--ink)" : "var(--ink-3)"));
    if (live) {
      if (hold > 0 && hold < 1 && !played.swell) { played.swell = 1; sound.startSwell(); }
      if (sound.swell) sound.setSwell(hold);
      if (hold >= 1 && !played.three) { played.three = 1; sound.stopSwell(); sound.three(); haptic.three(); }
    }
    // 4 三拍：预（收）→ 动（沿下文线飞）→ 续（落位，弹簧）
    const bt = t - 5.3;
    const b = beats(clamp(bt * (0.69 / 1.0), 0, 2)); // 分镜里放慢到约 1 秒，实机为 0.69 秒
    if (bt > 0) {
      c0.title.style.opacity = 0;
      flyer.style.opacity = b.land > 0.98 ? 0 : 1;
      flyer.style.fontWeight = Math.round(lerp(720, 650, b.move));
      const p = bez(ease.inOut(b.move));
      const s = lerp(1, 13 / 26, ease.inOut(b.move)) * (1 - 0.06 * Math.sin(b.pre * Math.PI / 2) * (1 - b.move));
      const lift = -4 * ease.pre(b.pre) * (1 - b.move);
      flyer.style.transform = `translate(${p.x}px, ${p.y + lift}px) scale(${s})`;
      curve.style.strokeDashoffset = CL * (1 - ease.inOut(b.move));
      curve.style.opacity = 1 - P(bt, 1.0, 1.6) * 0.9;
      tickEnd.style.opacity = b.land > 0 ? 1 : 0;
      landed.style.left = B.x - 24 + "px";
      landed.style.opacity = b.land > 0.02 ? 1 : 0;
      landed.style.transform = `translateY(${(1 - b.land) * -6}px)`;
      slotFill.style.opacity = 0.5 * clamp(b.land);
      // 行塌陷，下方的行用弹簧上移
      const col = spring(clamp(bt - 0.55, 0, 3), { stiffness: 170, damping: 17 });
      c0.r.style.opacity = 1 - P(bt, 0.3, 0.6);
      cands.slice(1).forEach((c, i) => { c.r.style.transform = `translateY(${-114 * col}px)`; });
      if (live && b.land > 0.01 && !played.thunk) played.thunk = 1;
    } else {
      flyer.style.opacity = 0; curve.style.strokeDashoffset = CL; tickEnd.style.opacity = 0; landed.style.opacity = 0; slotFill.style.opacity = 0;
      c0.r.style.opacity = 1; cands.slice(1).forEach((c) => (c.r.style.transform = ""));
    }
    // 5 第四条“到校”自动与学校安排合并：已在去处里，作为候选细字出现
    back.style.opacity = P(t, 3.3, 3.8) * 0.9;
    if (t < 0.01) played = {};
  }
  return { set, duration: 7.4, ph };
}

// ─────────────────── 智能通知：更正 → 雾凝聚成珠 ───────────────────
export function notify(root) {
  const ph = phone(root, { time: "20:41", dark: true });
  ph.style.setProperty("--paper", "#0d0e0c"); ph.style.setProperty("--ink", "#ecebe5"); ph.style.setProperty("--ink-2", "#a3a199"); ph.style.setProperty("--ink-3", "#6a685f"); ph.style.setProperty("--hair", "rgba(236,235,229,.14)");
  const clock = el("div", "abs", at(0, 120, { width: "390px", display: "flex", justifyContent: "center", color: "#ecebe5" }), numeralSVG("20:41", { height: 66, weight: 0.55, color: "#ecebe5" }), ph);
  el("div", "abs", at(0, 214, { width: "390px", textAlign: "center", fontSize: "14px", color: "#a3a199", letterSpacing: ".1em" }), "12 月 5 日　星期六", ph);
  // 通知：一句完整、准确的话
  const n = el("div", "abs", at(14, 560, { width: "362px", padding: "14px 16px 16px", borderRadius: "22px", background: "rgba(236,235,229,.09)", backdropFilter: "blur(20px)", color: "#ecebe5" }), "", ph);
  const nm = makeMark(14, { color: "#ecebe5" }); n.appendChild(nm.el); nm.el.style.verticalAlign = "-2px";
  el("span", "", { fontSize: "12px", color: "#a3a199", marginLeft: "8px", letterSpacing: ".06em" }, "HAIZ　·　王老师更正", n);
  el("span", "", { fontSize: "12px", color: "#6a685f", float: "right" }, "刚刚", n);
  el("div", "", { fontSize: "16px", lineHeight: "1.5", marginTop: "8px", fontWeight: 500 }, "体检定在下周四 15:20，实验楼一层。", n);
  el("div", "", { fontSize: "13px", lineHeight: "1.5", marginTop: "2px", color: "#a3a199" }, "原来说的“下周三下午，另行通知”已作废。", n);
  // 打开后：雾 → 珠
  const sheet = el("div", "abs", at(0, 0, { width: "390px", height: "844px", background: "var(--paper)", opacity: 0, zIndex: 12 }), "", ph);
  el("div", "meta abs", at(24, 92), "下周　·　12 月 7 日 — 13 日", sheet);
  const tl = el("div", "abs", at(24, 150, { width: "342px", height: "520px" }), "", sheet);
  const days = ["一", "二", "三", "四", "五"];
  days.forEach((d, i) => {
    el("div", "abs", { left: 0, right: 0, top: i * 96 + "px", height: "1px", background: "var(--hair)" }, "", tl);
    el("div", "tag abs", { left: 0, top: i * 96 + 8 + "px" }, "周" + d, tl);
  });
  const fog = el("div", "abs", { left: "60px", right: "0", top: 2 * 96 + 30 + "px", height: "60px", borderRadius: "30px", background: "radial-gradient(closest-side, rgba(150,170,190,.55), rgba(150,170,190,0))" }, "", tl);
  const fogLabel = el("div", "abs", { left: "76px", top: 2 * 96 + 50 + "px", fontSize: "17px", fontWeight: 260, color: "var(--ink-2)" }, "体检　<span style='font-size:12px'>下午 · 时间未定</span>", tl);
  const bead = el("div", "abs", { left: "60px", top: 3 * 96 + 26 + "px", width: "6px", height: "44px", borderRadius: "3px", background: "var(--lamp)", transformOrigin: "50% 0" }, "", tl);
  const beadLabel = el("div", "abs", { left: "78px", top: 3 * 96 + 24 + "px", fontSize: "20px", fontWeight: 640, whiteSpace: "nowrap" }, "体检", tl);
  const beadTime = el("div", "abs", { left: "78px", top: 3 * 96 + 54 + "px", fontSize: "13px", color: "var(--ink-2)", whiteSpace: "nowrap" }, "15:20 — 16:00　实验楼一层", tl);
  const lineage = el("div", "abs", { left: "78px", top: 3 * 96 + 76 + "px", fontSize: "12px", color: "var(--ink-3)", whiteSpace: "nowrap" }, "<s>周三下午，另行通知</s>　←　王老师 12/5 14:52", tl);
  const fg = finger(ph);
  function set(t) {
    // 0–1.2 锁屏，通知以三拍进入
    const b = beats(clamp((t - 0.4) * 0.69 / 0.9, 0, 2));
    n.style.opacity = b.move; n.style.transform = `translateY(${(1 - b.land) * 40}px) scale(${lerp(0.96, 1, b.land)})`;
    nm.signature(clamp(t - 0.4, 0, 1));
    // 点开
    if (t > 1.9 && t < 2.5) fg.at(195, 610, P(t, 1.9, 2.0) * (1 - P(t, 2.35, 2.5))); else fg.hide();
    const o = P(t, 2.3, 2.8);
    sheet.style.opacity = o;
    // 雾凝聚：从周三的柔边区域收缩、下移到周四 15:20 的珠
    const c = ease.inOut(P(t, 3.1, 4.3));
    const sp = spring(clamp(t - 3.1, 0, 3) * 0.9, { stiffness: 120, damping: 13 });
    fog.style.top = lerp(2 * 96 + 30, 3 * 96 + 26, c) + "px";
    fog.style.left = lerp(60, 57, c) + "px"; fog.style.right = lerp(0, 342 - 69, c) + "px";
    fog.style.height = lerp(60, 44, c) + "px"; fog.style.opacity = 1 - P(t, 3.8, 4.4);
    fogLabel.style.opacity = 1 - P(t, 3.1, 3.6);
    bead.style.opacity = P(t, 3.8, 4.1); bead.style.transform = `scaleY(${lerp(0.3, 1, clamp(sp))})`;
    beadLabel.style.opacity = P(t, 3.9, 4.3); beadLabel.style.fontWeight = Math.round(lerp(260, 640, P(t, 3.9, 4.6)));
    beadTime.style.opacity = P(t, 4.2, 4.6); lineage.style.opacity = P(t, 4.6, 5.1);
  }
  return { set, duration: 5.6, ph };
}

// ─────────────────── 课程：下周一 ───────────────────
const PERIODS = [
  ["07:30", "早读", 25, ""], ["08:00", "物理", 40, "交实验报告"], ["08:50", "数学", 40, ""], ["09:55", "语文", 40, ""], ["10:45", "英语", 40, "带听力耳机"],
  ["11:35", "化学", 40, ""], ["14:30", "体育", 40, "带运动鞋"], ["15:20", "生物", 40, ""], ["16:10", "班会", 40, ""], ["19:00", "晚修", 120, ""],
];
export function courses(root) {
  const ph = phone(root, { nav: "课程", time: "15:31" });
  el("div", "meta abs", at(24, 92), "下周一　·　12 月 7 日　·　第 14 周", ph);
  const head = el("div", "abs", at(22, 120, { fontSize: "40px", fontWeight: 640, letterSpacing: "-.01em" }), "第一节　物理", ph);
  el("div", "abs", at(24, 172, { fontSize: "15px", color: "var(--ink-2)" }), "实验楼 302　·　王老师", ph);
  const wrap = el("div", "abs", at(24, 220, { width: "342px", height: "520px" }), "", ph);
  // 节次带：高度与时长成比例；午休与晚饭是空白（不画框）
  const rows = []; let y = 0;
  PERIODS.forEach(([t, name, dur, next], i) => {
    let gap = "";
    if (t === "14:30") { y += 26; gap = "午休"; }
    if (t === "19:00") { y += 18; gap = "晚饭"; }
    const h = dur * 0.9 + 4;
    const r = el("div", "abs", { left: 0, right: 0, top: y + "px", height: h + "px" }, "", wrap);
    if (gap) el("div", "tag abs", { left: "84px", top: "-19px" }, gap, r);
    el("div", "abs", { left: 0, right: 0, top: 0, height: "1px", background: "var(--hair)" }, "", r);
    el("div", "abs", { left: 0, top: "7px", fontSize: "12px", color: "var(--ink-3)", fontVariantNumeric: "tabular-nums" }, t, r);
    const nm = el("div", "abs", { left: "84px", top: "4px", fontSize: i === 1 ? "19px" : "17px", fontWeight: i === 1 ? 680 : 400 }, name, r);
    let nx = null;
    if (next) {
      nx = el("div", "abs", { right: 0, top: "7px", fontSize: "12px", color: i === 1 ? "var(--lamp)" : "var(--ink-2)", fontWeight: i === 1 ? 600 : 400 }, (i === 1 ? "⟋ " : "") + next, r);
    }
    rows.push({ r, y, h, nm, nx }); y += h;
  });
  // 展开：点物理，就地展开（不弹层）
  const det = el("div", "abs", { left: "84px", top: "34px", width: "258px", opacity: 0 }, "", rows[1].r);
  det.innerHTML = `<div style="font-size:13px;line-height:1.9;color:var(--ink-2)">
    <div>实验报告　<span style="color:var(--ink)">已写 38 分钟</span>　<span style="display:inline-block;width:46px;height:7px;vertical-align:1px;background:repeating-linear-gradient(-45deg,var(--ink) 0 1px,transparent 1px 4px);opacity:.7"></span></div>
    <div>第 6 章　电磁感应　·　课本 p.112</div>
    <div style="color:var(--ink-3)">来源：王老师 12/5 家长群</div></div>`;
  const fg = finger(ph);
  function set(t) {
    // 进场：节次从中间向两边展开（时间被拉开）
    const a = spring(clamp(t, 0, 3) * 1.2, { stiffness: 150, damping: 16 });
    rows.forEach((o, i) => { o.r.style.top = lerp(rows[1].y, o.y, a) + "px"; o.r.style.opacity = clamp(a * 1.4 - Math.abs(i - 1) * 0.06); });
    head.style.fontWeight = Math.round(lerp(220, 640, P(t, 0, 0.9)));
    // 点击展开
    if (t > 1.8 && t < 2.4) fg.at(160, 220 + rows[1].y + 16, P(t, 1.8, 1.9) * (1 - P(t, 2.25, 2.4))); else fg.hide();
    const e = spring(clamp(t - 2.1, 0, 3), { stiffness: 190, damping: 18 });
    const grow = 78 * e;
    rows[1].r.style.height = rows[1].h + grow + "px";
    det.style.opacity = P(t, 2.25, 2.6);
    rows.forEach((o, i) => { if (i > 1) o.r.style.transform = `translateY(${grow}px)`; });
  }
  return { set, duration: 3.4, ph };
}

// ─────────────────── 一卷：语义缩放（天 → 周 → 学期 → 年轮） ───────────────────
export function zoom(root) {
  const ph = phone(root, { nav: "一卷", time: "21:06" });
  const title = el("div", "meta abs", at(24, 92), "", ph);
  const big = el("div", "abs", at(22, 116, { fontSize: "34px", fontWeight: 640 }), "", ph);
  const L = (name) => el("div", "abs", at(0, 180, { width: "390px", height: "580px", transformOrigin: "50% 30%" }), "", ph);
  // 天
  const day = L();
  [["15:00", "到家", 260], ["16:00", "物理实验报告", 640, 1], ["17:00", "", 0], ["18:00", "晚饭", 260], ["19:00", "数学周末卷 · 第 3 套", 420], ["20:00", "", 0], ["21:00", "现在", 0, 2], ["22:00", "", 0]].forEach(([t, x, w, k], i) => {
    el("div", "abs", { left: "24px", right: "24px", top: i * 64 + "px", height: "1px", background: "var(--hair)" }, "", day);
    el("div", "tag abs", { left: "24px", top: i * 64 + 8 + "px" }, t, day);
    if (x) el("div", "abs", { left: "96px", top: i * 64 + 4 + "px", fontSize: k === 1 ? "22px" : "16px", fontWeight: w || 400, color: k === 2 ? "var(--lamp)" : "" }, x, day);
    if (k === 1) el("div", "abs", { left: "96px", top: i * 64 + 36 + "px", width: "120px", height: "8px", background: "repeating-linear-gradient(-45deg,var(--ink) 0 1px,transparent 1px 4px)", opacity: 0.6 }, "", day);
    if (k === 2) el("div", "abs", { left: "24px", right: "24px", top: i * 64 + "px", height: "1.5px", background: "var(--lamp)" }, "", day);
  });
  // 周：在校五天被压缩成地层，周末被拉开
  const week = L();
  const wd = ["一", "二", "三", "四", "五"];
  wd.forEach((d, i) => {
    el("div", "abs", { left: "24px", right: "24px", top: i * 13 + "px", height: "1px", background: "var(--ink)", opacity: 0.18 + i * 0.04 }, "", week);
  });
  el("div", "tag abs", { left: "24px", top: "70px" }, "周一 — 周五　在校", week);
  [["周六", ["到家 12:10", "物理实验报告　已写 38 分钟", "数学周末卷"], 110], ["周日", ["10:00 数学周末卷", "18:30 返校"], 250]].forEach(([d, items, y]) => {
    el("div", "abs", { left: "24px", right: "24px", top: y + "px", height: "1px", background: "var(--hair)" }, "", week);
    el("div", "abs", { left: "24px", top: y + 10 + "px", fontSize: "22px", fontWeight: 640 }, d, week);
    items.forEach((s, j) => el("div", "abs", { left: "96px", top: y + 14 + j * 30 + "px", fontSize: "15px", color: "var(--ink-2)" }, s, week));
  });
  el("div", "abs", { left: "24px", right: "24px", top: "400px", height: "1px", background: "var(--hair)" }, "", week);
  el("div", "tag abs", { left: "24px", top: "410px" }, "下周　体检 周四 15:20", week);
  // 学期：二十周，每周一根线；考试是墙，未定的是雾
  const term = L();
  for (let i = 0; i < 20; i++) {
    const y = i * 26;
    const cur = i === 12;
    el("div", "abs", { left: cur ? "24px" : "60px", right: "24px", top: y + "px", height: cur ? "1.5px" : "1px", background: cur ? "var(--lamp)" : "var(--ink)", opacity: cur ? 1 : i < 12 ? 0.32 : 0.14 }, "", term);
    if (i % 4 === 0 || cur) el("div", "tag abs", { left: "24px", top: y - 6 + "px", color: cur ? "var(--lamp)" : "" }, cur ? "" : i + 1, term);
  }
  el("div", "abs", { left: "60px", right: "24px", top: 14 * 26 - 1 + "px", height: "3px", background: "var(--ink)" }, "", term);
  el("div", "abs", { left: "250px", top: 14 * 26 - 22 + "px", fontSize: "13px", fontWeight: 640 }, "月考　12/15", term);
  el("div", "abs", { left: "60px", right: "24px", top: 19 * 26 - 1 + "px", height: "3px", background: "var(--ink)" }, "", term);
  el("div", "abs", { left: "250px", top: 19 * 26 - 22 + "px", fontSize: "13px", fontWeight: 640 }, "期末", term);
  el("div", "abs", { left: "96px", top: 12 * 26 - 22 + "px", fontSize: "13px", color: "var(--lamp)", fontWeight: 600 }, "第 13 周　这周", term);
  // 年轮：一圈一周，角度是星期
  const ring = L();
  const svgNS = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(svgNS, "svg"); s.setAttribute("viewBox", "-200 -200 400 400"); Object.assign(s.style, { position: "absolute", left: "15px", top: "20px", width: "360px", height: "360px" });
  let d = ""; const turns = 20;
  for (let k = 0; k <= turns * 140; k++) { const a = (k / 140) * Math.PI * 2 - Math.PI / 2; const r = 22 + (k / 140) * 8.2; d += (k ? "L" : "M") + (Math.cos(a) * r).toFixed(1) + "," + (Math.sin(a) * r).toFixed(1); }
  const sp = document.createElementNS(svgNS, "path"); sp.setAttribute("d", d); sp.setAttribute("fill", "none"); sp.setAttribute("stroke", "var(--ink)"); sp.setAttribute("stroke-width", ".7"); sp.setAttribute("opacity", ".4"); s.appendChild(sp);
  const mark = (week, dayFrac, cls) => { const a = dayFrac * Math.PI * 2 - Math.PI / 2; const r = 22 + (week + dayFrac) * 8.2; const c = document.createElementNS(svgNS, "circle"); c.setAttribute("cx", Math.cos(a) * r); c.setAttribute("cy", Math.sin(a) * r); c.setAttribute("r", cls === "now" ? 3.4 : 2.4); c.setAttribute("fill", cls === "now" ? "var(--lamp)" : "var(--ink)"); s.appendChild(c); };
  mark(12, 5.9 / 7, "now"); mark(14, 0.1, "x"); mark(14, 1 / 7, "x"); mark(19, 2 / 7, "x"); mark(19, 3 / 7, "x"); mark(13, 3.6 / 7, "x");
  ring.appendChild(s);
  el("div", "abs", at(0, 396, { width: "390px", textAlign: "center" }), numeralSVG("13", { height: 34, weight: 0.9 }) + "<span style='font-size:20px;color:var(--ink-3);margin:0 6px'>/</span>" + numeralSVG("20", { height: 34, weight: 0.4 }), ring);
  el("div", "tag abs", at(0, 452, { width: "390px", textAlign: "center" }), "一圈一周　·　角度是星期　·　不记分、不比较", ring);
  const layers = [day, week, term, ring];
  const titles = [["今天", "周六　12 月 5 日"], ["这周", "第 13 周"], ["这学期", "高二上　20 周"], ["年轮", "一卷的端面"]];
  function set(t) {
    const x = clamp(t / 1.7, 0, 3.0001); const i = Math.min(3, Math.floor(x)); const f = x - i;
    const k = ease.inOut(clamp((f - 0.55) / 0.45));
    layers.forEach((l, j) => {
      let o = 0, s = 1;
      if (j === i) { o = 1 - k; s = lerp(1, 0.72, k); }
      else if (j === i + 1) { o = k; s = lerp(1.35, 1, k); }
      l.style.opacity = o; l.style.transform = `scale(${s})`; l.style.visibility = o > 0.001 ? "visible" : "hidden";
    });
    const ti = k > 0.5 && i < 3 ? i + 1 : i;
    big.textContent = titles[ti][0]; title.textContent = titles[ti][1];
    big.style.fontWeight = Math.round(lerp(640, 260, Math.sin(k * Math.PI)));
  }
  return { set, duration: 5.8, ph };
}

// ─────────────────── 专注：静场 ───────────────────
export function focus(root) {
  const ph = phone(root, { nav: null, time: "16:02" });
  const top = el("div", "abs", at(24, 92, { fontSize: "15px", fontWeight: 400, transformOrigin: "0 0" }), "", ph);
  const meta = el("div", "meta abs", at(24, 92), "下一件事", ph);
  const hero = el("div", "abs", at(22, 118, { fontSize: "48px", fontWeight: 650, letterSpacing: "-.01em", transformOrigin: "0 0", whiteSpace: "nowrap" }), "物理实验报告", ph);
  const sub = el("div", "abs", at(24, 184, { fontSize: "15px", color: "var(--ink-2)" }), "返校前写完。周一第一节，交给王老师。", ph);
  const start = el("div", "abs", at(24, 236, { fontSize: "15px", fontWeight: 600 }), "<span class='lamp'>⟋</span> 开始专注", ph);
  const rest = el("div", "abs", at(24, 300, { width: "342px", fontSize: "15px", lineHeight: "2.4", color: "var(--ink-2)" }), "今晚　整理错题本<br>周日 10:00　数学周末卷<br>周日 18:30　返校", ph);
  const cv = el("canvas", "abs", at(0, 160, { width: "390px", height: "460px" }), "", ph);
  cv.width = 780; cv.height = 920;
  const clock = el("div", "abs", at(0, 650, { width: "390px", display: "flex", justifyContent: "center" }), "", ph);
  const clockCap = el("div", "meta abs", at(0, 720, { width: "390px", textAlign: "center" }), "", ph);
  // 收尾：迹落到任务的槽里
  const after = el("div", "abs", at(24, 640, { width: "342px", opacity: 0 }), "", ph);
  after.innerHTML = `<div class="tag">物理实验报告　·　可以做的时间</div>
   <div style="position:relative;height:40px;margin-top:10px">
     <div style="position:absolute;left:0;right:30px;top:16px;height:8px;border:1px solid var(--ink);border-right:none"></div>
     <div style="position:absolute;right:30px;top:0;width:2px;height:28px;background:var(--ink)"></div>
     <div class="trace" style="position:absolute;left:0;top:17px;height:6px;width:0;background:repeating-linear-gradient(-45deg,var(--ink) 0 1px,transparent 1px 4px)"></div>
     <div class="tag" style="position:absolute;right:0;top:30px">周一 08:00</div>
   </div><div style="font-size:15px;margin-top:6px"><span style="font-weight:640">已写 38 分钟</span>　<span style="color:var(--ink-3)">这次的形状，留在专注记录里</span></div>`;
  const trace = after.querySelector(".trace");
  const fg = finger(ph);
  const g = cv.getContext("2d");
  // 由这次专注的时间线生成的形体：匀速时平滑缠绕，暂停处出现折角。几何不随时长变大（不评价人）。
  const pauses = [0.42];
  function curvePt(u) {
    let a = u * Math.PI * 7.2, kink = 0;
    for (const p of pauses) { const d = u - p; kink += Math.exp(-(d * d) / 0.0006) * 1.0; }
    const r = 70 + 22 * Math.sin(u * 9.0) + 40 * kink;
    return [Math.cos(a) * r, (u - 0.5) * 230 + kink * 30, Math.sin(a) * r];
  }
  function draw(grow, rot, squash) {
    g.clearRect(0, 0, 780, 920);
    g.save(); g.translate(390, 430); g.scale(2, 2);
    const sh = g.createRadialGradient(0, 150, 4, 0, 150, 110); sh.addColorStop(0, `rgba(20,20,18,${0.10 * grow})`); sh.addColorStop(1, "rgba(20,20,18,0)");
    g.fillStyle = sh; g.save(); g.translate(0, 150); g.scale(1, 0.18); g.beginPath(); g.arc(0, 0, 110, 0, 7); g.restore(); g.fill();
    const N = Math.max(2, Math.floor(260 * grow));
    const quads = [];
    const ry = rot, cy = Math.cos(ry), sy = Math.sin(ry), tilt = 0.42, ct = Math.cos(tilt), st = Math.sin(tilt);
    const P3 = (p) => { let [x, y, z] = p; const x1 = x * cy + z * sy, z1 = -x * sy + z * cy; const y1 = y * ct - z1 * st, z2 = y * st + z1 * ct; return [x1, y1 * (1 - squash * 0.94), z2]; };
    let prev = null;
    for (let i = 0; i <= N; i++) {
      const u = (i / 260);
      const c = curvePt(u), c2 = curvePt(u + 0.002);
      const tx = c2[0] - c[0], ty = c2[1] - c[1], tz = c2[2] - c[2];
      // 带的宽度方向：沿 y 轴与切线的叉积
      let bx = -tz, by = 0, bz = tx; const bl = Math.hypot(bx, bz) || 1; bx /= bl; bz /= bl;
      const w = 16 * (0.6 + 0.4 * Math.sin(u * Math.PI));
      const A = P3([c[0] + bx * w * 0.3, c[1] - w, c[2] + bz * w * 0.3]), B = P3([c[0] - bx * w * 0.3, c[1] + w, c[2] - bz * w * 0.3]);
      if (prev) {
        const nz = (A[2] + B[2] + prev[0][2] + prev[1][2]) / 4;
        // 法线近似：带面方向
        const ex = A[0] - prev[0][0], ey = A[1] - prev[0][1], fx = B[0] - A[0], fy = B[1] - A[1];
        const cross = ex * fy - ey * fx;
        quads.push({ z: nz, pts: [prev[0], A, B, prev[1]], shade: cross, u });
      }
      prev = [A, B];
    }
    quads.sort((a, b) => a.z - b.z);
    for (const q of quads) {
      const lit = clamp(0.55 + 0.45 * Math.tanh(q.shade / 60) * 0.8 + q.z / 600);
      const v = Math.round(lerp(150, 236, lit));
      const col = `rgb(${v},${v - 2},${v - 7})`;
      g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 0.6; g.lineJoin = "round";
      g.beginPath(); q.pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill(); g.stroke();
      // 灯色只在边缘
      g.strokeStyle = getComputedStyle(ph).getPropertyValue("--lamp") || "#e2862a"; g.globalAlpha = 0.9; g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(q.pts[1][0], q.pts[1][1]); g.lineTo(q.pts[0][0], q.pts[0][1]); g.stroke(); g.globalAlpha = 1;
    }
    g.restore();
  }
  function set(t) {
    // 0–0.8 起点
    if (t > 0.5 && t < 1.0) fg.at(80, 246, P(t, 0.5, 0.6) * (1 - P(t, 0.85, 1.0))); else fg.hide();
    const rec = ease.inOut(P(t, 0.9, 1.9)); // 退场：其他文字变细直到消失
    [sub, start, rest, meta].forEach((n) => { n.style.opacity = 1 - rec; n.style.fontWeight = Math.round(lerp(400, 100, rec)); });
    const back = ease.inOut(P(t, 7.9, 8.8));
    hero.style.transform = `translate(${0}px, ${-26 * rec}px) scale(${lerp(1, 15 / 48, rec)})`;
    hero.style.fontWeight = Math.round(lerp(650, 520, rec));
    ph.style.background = `color-mix(in srgb, var(--paper) ${100 - rec * 100 + back * 100}%, var(--paper-2))`;
    // 形体生长（模拟 38 分钟压缩到 5 秒）；4.0–4.9 暂停
    const run = P(t, 1.8, 7.0);
    const paused = t > 4.0 && t < 4.9;
    const grow = run;
    const squash = ease.inOut(P(t, 7.2, 7.9));
    const vis = 1 - P(t, 7.75, 7.95);
    cv.style.opacity = P(t, 1.6, 2.0) * vis;
    draw(grow, t * 0.35, squash);
    const mins = Math.round(run * 38), secs = Math.round((run * 38 * 60) % 60);
    const mm = String(mins).padStart(2, "0"), ss = String(paused ? 12 : secs).padStart(2, "0");
    clock.innerHTML = numeralSVG(mm + ":" + ss, { height: 40, weight: paused ? 0.35 : 0.8, color: paused ? "var(--ink-3)" : "var(--ink)" });
    clock.style.opacity = P(t, 1.8, 2.2) * (1 - P(t, 7.4, 7.8));
    clockCap.textContent = paused ? "暂停　·　形体在这里会留下一个折角" : "按住形体：暂停";
    clockCap.style.opacity = clock.style.opacity;
    if (t > 3.9 && t < 4.95) fg.at(195, 400, P(t, 3.9, 4.0) * (1 - P(t, 4.85, 4.95)), 0.9); else if (!(t > 0.5 && t < 1.0)) fg.hide();
    // 收尾：压扁成迹，落进槽里
    after.style.opacity = P(t, 7.7, 8.1);
    trace.style.width = lerp(0, 120, spring(clamp(t - 7.8, 0, 3), { stiffness: 160, damping: 15 })) + "px";
    hero.style.opacity = 1;
    if (back > 0) { hero.style.transform = `translate(0, ${-26 * (1 - back)}px) scale(${lerp(15 / 48, 1, back)})`; hero.style.fontWeight = 650; sub.style.opacity = back; sub.style.fontWeight = 400; }
  }
  return { set, duration: 9.4, ph };
}

export const FLOWS = { home, intake, notify, courses, zoom, focus };
