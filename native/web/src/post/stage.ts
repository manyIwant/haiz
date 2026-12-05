// @ts-nocheck
/**
 * HAIZ POST · the stage (仪式层). Ported from the round-3 workshop (v3/workshop.html) into the app:
 * the same media shader, plate, Verlet paper and time seam, now driven by a real letter and saved.
 *
 *   make:   compose (preview, doodle) → print (one gesture per medium) → tear (perforations break
 *           one by one) → split (along the time seam) → post (stick the future half, press, swipe up)
 *   arrive: open the envelope → postmark → reply (pressed in) → reunion (snap, stitch) → done
 *
 * What changed from the prototype: no innerHTML anywhere (titles are user text), the loop sleeps
 * when the page is hidden and stops on close, every step can be skipped, pointer capture works
 * with touch and mouse alike, and the result (spec + how it was printed) is handed back to be
 * stored with the letter so the stamp is reproduced exactly later.
 */
import { W, H, texture, grow, mediumOf, seamOf, halfPath, stitchPoints, decorate, futureTex, pastTex } from "./render";
import { World, Piece, drawPiece, drawFibers } from "./engine/paper";
import { inkOf, seriesName, daysBetween } from "./engine/compose";
import { fx, three, bell } from "../afterword/beat";

const SW = 390, SH = 844, DPR = Math.min(2, window.devicePixelRatio || 1);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = { inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), out: (t) => 1 - Math.pow(1 - t, 3), in: (t) => t * t * t };
const STAGES = {
  bench: { bg: "#e6e1d6", dark: false },
  steel: { bg: "#17191c", dark: true, glow: "rgba(226,134,42,.18)" },
  studio: { bg: "#dcd8cf", dark: false, glow: "rgba(255,255,255,.5)" },
  raking: { bg: "#2a2622", dark: true, glow: "rgba(255,220,170,.16)" },
  sun: { bg: "#efe3c4", dark: false, glow: "rgba(255,244,210,.9)" },
  mat: { bg: "#2f4a42", dark: true, grid: true },
  desk: { bg: "#1b2230", dark: true, glow: "rgba(226,134,42,.22)" },
};
const PREV = { cx: 195, cy: 250, s: 0.5 };
const PR = { cx: 195, cy: 400, s: 0.78 };
const TK = 0.62, SK = 0.86;
const ENV = { x: 195, y: 560, w: 320, h: 196 };
const AR = { cx: 220, cy: 400, s: 0.86 };
const RU = { cx: 195, cy: 380, s: 0.86 };

export class PostStage {
  constructor(canvas, o) {
    this.cv = canvas; this.g = canvas.getContext("2d"); this.o = o; this.lamp = o.lamp || "#e2862a";
    canvas.width = SW * DPR; canvas.height = SH * DPR;
    this.S = { step: "", spec: o.spec ? { ...o.spec } : null, drawing: false, print: null };
    this.stage = STAGES.bench; this.hint = { k: "", h: "", s: "" }; this.alive = true; this.down = null;
    this.bind();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    this.vis = () => { if (!document.hidden && this.alive && !this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); } };
    document.addEventListener("visibilitychange", this.vis);
    if (o.mode === "arrive") this.stepArrive(); else this.stepCompose();
  }
  destroy() { this.alive = false; cancelAnimationFrame(this.raf); this.raf = 0; document.removeEventListener("visibilitychange", this.vis); this.unbind?.(); }
  emit() { this.o.onChange?.({ step: this.S.step, hint: { ...this.hint }, dark: this.stage.dark, sheet: this.sheet || null, skippable: !!this.skippable, drawing: this.S.drawing, spec: this.S.spec, extra: this.extra || null }); }
  setHint(k, h, s = "") { this.hint = { k, h, s }; this.emit(); }

  /* ---------------- textures ---------------- */
  tex(spec, o = {}) { return texture(spec, o); }
  letter() { return this.o.letter; }

  /* ---------------- make · compose ---------------- */
  stepCompose() { this.S.step = "compose"; this.stage = STAGES.bench; this.skippable = false; this.sheet = "compose"; this.prevTex = null; this.setHint("制版", "", ""); }
  setSpec(spec) { this.S.spec = { ...spec }; this.prevTex = null; this.emit(); }
  setDrawing(on) { this.S.drawing = on; this.emit(); }
  clearDoodle() { this.S.spec.doodle = []; this.S.spec.doodleV = (this.S.spec.doodleV || 0) + 1; this.prevTex = null; }
  toPlate(x, y) { return [(x - PREV.cx) / PREV.s + W / 2, (y - PREV.cy) / PREV.s + H / 2]; }
  drawCompose() {
    const sp = this.S.spec; if (!sp) return;
    if (!this.prevTex || this.prevDirty) { this.prevTex = this.tex(sp, grow(sp, 1)); this.prevDirty = false; }
    this.blit(this.prevTex, PREV.cx, PREV.cy, PREV.s, 0, 1, 0.22);
    if (this.S.drawing) { const g = this.g; g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.strokeStyle = this.lamp; g.setLineDash([4, 4]); g.strokeRect(PREV.cx - W * PREV.s / 2 - 4, PREV.cy - H * PREV.s / 2 - 4, W * PREV.s + 8, H * PREV.s + 8); g.restore(); }
  }

  /* ---------------- make · print ---------------- */
  stepPrint() {
    const S = this.S; S.step = "print"; S.drawing = false; const m = mediumOf(S.spec);
    S.print = { p: 0, pass: 0, mis: [[0, 0], [0, 0], [0, 0]], relief: 0, light: [-0.5, -0.6, 0.65], exposure: 0, wash: 0, done: false, path: [] };
    this.sheet = null; this.skippable = true; this.seam = seamOf(S.spec);
    this.stage = { intaglio: STAGES.steel, riso: STAGES.studio, emboss: STAGES.raking, cyanotype: STAGES.sun }[m];
    if (m === "intaglio") this.setHint("雕版", "向下拖动压印滚筒", "线一行一行出现；寄往未来的那半枚只留草图，在路上一天天刻完");
    if (m === "riso") this.setHint("孔版 · 第 1 块版", "从左往右推滚筒", "三块版、三种油墨一层层叠；推得越歪，套印错位越大");
    if (m === "emboss") this.setHint("压印", "按住邮票，压得越久越深", "松手后移动手指，光跟着走");
    if (m === "cyanotype") this.setHint("蓝晒", "按住，让阳光照在纸上", "晒够以后来回擦洗，黄绿色会变成普鲁士蓝");
  }
  misSpec(mi) { return { ...this.S.spec, misreg: [mi[1][0], mi[1][1]] }; }
  printState() {
    const m = mediumOf(this.S.spec), P = this.S.print;
    if (m === "intaglio") return { past: { progress: P.p }, fut: { progress: 0 } };
    if (m === "riso") { const L = [P.pass > 2 ? 1 : 0, P.pass > 1 ? 1 : 0, P.pass > 0 ? 1 : 0]; return { past: { layers: L }, fut: { layers: L.map((v, i) => (i === 2 ? v * 0.6 : 0)) } }; }
    if (m === "emboss") return { past: { relief: P.relief, light: P.light }, fut: { relief: Math.min(P.relief, 1.5), light: P.light } };
    return { past: { exposure: P.exposure, wash: P.wash }, fut: { exposure: Math.min(P.exposure, 0.12), wash: P.wash } };
  }
  drawDiptych(cx, cy, s, pastT, futT, { rot = 0, alpha = 1, seamLine = 0.5 } = {}) {
    const g = this.g; g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.globalAlpha = alpha; g.translate(cx, cy); g.rotate(rot); g.scale(s, s); g.translate(-W / 2, -H / 2);
    g.save(); g.clip(halfPath(this.seam, "past")); g.drawImage(pastT, 0, 0, W, H); g.restore();
    g.save(); g.clip(halfPath(this.seam, "future")); g.drawImage(futT, 0, 0, W, H); g.restore();
    if (seamLine) { g.strokeStyle = "rgba(0,0,0,.25)"; g.setLineDash([2, 3]); g.lineWidth = 0.8; g.globalAlpha = alpha * seamLine; g.beginPath(); this.seam.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.stroke(); g.setLineDash([]); }
    g.restore();
  }
  drawPrint() {
    const S = this.S, m = mediumOf(S.spec), P = S.print, g = this.g;
    const st = this.printState(); const spec = m === "riso" ? this.misSpec(P.mis) : S.spec;
    const k = JSON.stringify([st, P.mis, P.drum != null ? Math.round(P.drum) : null]);
    if (k !== this.printKey) { this.printKey = k; this.pT = this.tex(spec, st.past); this.fT = this.tex(spec, st.fut); }
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.fillStyle = inkOf(S.spec).paper; g.shadowColor = "rgba(0,0,0,.3)"; g.shadowBlur = 20; g.fillRect(PR.cx - W * PR.s / 2 - 22, PR.cy - H * PR.s / 2 - 22, W * PR.s + 44, H * PR.s + 44); g.restore();
    this.drawDiptych(PR.cx, PR.cy, PR.s, this.pT, this.fT);
    if (m === "riso" && P.drum != null && P.pass < 3) {
      const nxt = [P.pass + 1 > 2 ? 1 : 0, P.pass + 1 > 1 ? 1 : 0, 1];
      if (this.nextKey !== P.pass + ":" + JSON.stringify(P.mis)) { this.nextKey = P.pass + ":" + JSON.stringify(P.mis); const sp2 = this.misSpec(P.mis); this.nP = this.tex(sp2, { layers: nxt }); this.nF = this.tex(sp2, { layers: nxt.map((v, i) => (i === 2 ? v * 0.6 : 0)) }); }
      g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.beginPath(); g.rect(0, 0, P.drum, SH); g.clip(); g.setTransform(1, 0, 0, 1, 0, 0); this.drawDiptych(PR.cx, PR.cy, PR.s, this.nP, this.nF, { seamLine: 0 }); g.restore();
      g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); const ink = inkOf(S.spec); const col = [ink.ink3 || ink.ink2, ink.ink2, ink.ink1][P.pass]; const lg = g.createLinearGradient(P.drum - 16, 0, P.drum + 16, 0); lg.addColorStop(0, "rgba(0,0,0,0)"); lg.addColorStop(0.5, col); lg.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = lg; g.globalAlpha = 0.85; g.fillRect(P.drum - 16, PR.cy - H * PR.s / 2 - 40, 32, H * PR.s + 80); g.restore();
    }
    if (m === "intaglio" && P.p < 1) { const y = PR.cy - H * PR.s / 2 + P.p * H * PR.s; g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); const lg = g.createLinearGradient(0, y - 18, 0, y + 18); lg.addColorStop(0, "rgba(255,240,210,0)"); lg.addColorStop(0.45, "rgba(220,224,230,.95)"); lg.addColorStop(0.55, "rgba(120,124,130,.95)"); lg.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = lg; g.fillRect(PR.cx - W * PR.s / 2 - 40, y - 18, W * PR.s + 80, 36); g.fillStyle = this.lamp; g.fillRect(PR.cx + W * PR.s / 2 + 30, y - 10, 6, 20); g.restore(); }
    if (m === "emboss" && P.holding) { g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.strokeStyle = "rgba(255,220,170,.6)"; g.lineWidth = 2; g.beginPath(); g.arc(P.hx, P.hy, 20 + P.relief * 2, 0, Math.PI * 2 * (P.relief / 15)); g.stroke(); g.restore(); }
    if (m === "cyanotype") { g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); if (P.holding) { const rg = g.createRadialGradient(P.hx, P.hy, 0, P.hx, P.hy, 260); rg.addColorStop(0, "rgba(255,250,220,.35)"); rg.addColorStop(1, "rgba(255,250,220,0)"); g.fillStyle = rg; g.fillRect(0, 0, SW, SH); } if (P.exposure > 0.9 && P.wash < 1) { g.fillStyle = "rgba(60,110,160,.18)"; for (const [x, y, r] of P.drops || []) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } } g.restore(); }
  }
  printDone() {
    const P = this.S.print; if (P.done) return; P.done = true; three();
    const m = mediumOf(this.S.spec);
    this.extra = m === "riso" ? `三块版的套印错位 ${P.mis.map((x) => Math.hypot(x[0], x[1]).toFixed(1)).join(" / ")} 像素，来自你推滚筒的手` : m === "emboss" ? `压印深度 ${P.relief.toFixed(1)}` : m === "cyanotype" ? `曝光 ${P.exposure.toFixed(2)} · 水洗 ${Math.round(P.wash * 100)}%` : "印好了";
    this.sheet = "printed"; this.skippable = false; this.emit();
  }
  record() { const P = this.S.print || {}; return { mis: P.mis || [[0, 0], [1.1, -0.7], [0, 0]], relief: Math.max(P.relief || 0, 4), exposure: Math.max(P.exposure || 0, 0.4), wash: Math.max(P.wash ?? 1, 0.2), light: P.light || [-0.5, -0.6, 0.65], auto: false }; }
  finalPast() { return pastTex(this.S.spec, this.record()); }
  futAt(f) { return futureTex(this.S.spec, this.record(), f); }

  /* ---------------- make · tear ---------------- */
  stepTear() {
    const S = this.S; S.step = "tear"; this.stage = STAGES.mat; this.sheet = null; this.skippable = true;
    this.setHint("撕取", "按住邮票，往外撕", "齿孔一孔一孔地断开；慢慢撕，撕口会留下纤维");
    const w = W * TK, h = H * TK; const world = new World(); world.bounds = { x: -400, y: 40, w: 1200, h: 780 };
    const nb = world.add(new Piece("nb", 195 - w - 20, 320, w, h, 4, 5)); nb.nodes.forEach((n) => (n.pin = true)); nb.locked = true;
    const ours = world.add(new Piece("ours", 195 - 20, 320, w, h, 4, 5));
    world.perforate(nb, nb.nx, ours, 0, { strength: 7, seed: S.spec.seed });
    world.onBreak = (q, left) => { fx.pop(); if (left === 0) setTimeout(() => this.tearDone(), 500); };
    this.world = world; this.nb = nb; this.ours = ours;
    this.nbTex = this.tex({ ...S.spec, seed: S.spec.seed + 1 }, grow(S.spec, 1));
    const c = document.createElement("canvas"); c.width = W * 2; c.height = H * 2; const x = c.getContext("2d"); x.scale(2, 2); const seam = this.seam;
    const pT = this.finalPast(), fT = this.futAt(0);
    x.save(); x.clip(halfPath(seam, "past")); x.drawImage(pT, 0, 0, W, H); x.restore(); x.save(); x.clip(halfPath(seam, "future")); x.drawImage(fT, 0, 0, W, H); x.restore();
    this.wholeTex = c; this.pastT = pT; this.fut0 = fT;
  }
  drawTear() {
    const g = this.g; this.world.step();
    drawPiece(g, this.nb, this.nbTex, { dpr: DPR, shadow: 0.2 });
    drawPiece(g, this.ours, this.wholeTex, { dpr: DPR });
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); drawFibers(g, this.world, inkOf(this.S.spec).paper); g.restore();
    const left = this.world.remaining(), all = this.world.perfs.length; g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.fillStyle = "rgba(233,228,216,.6)"; g.font = '12px "Noto Sans SC", sans-serif'; g.fillText(`齿孔 ${all - left} / ${all}`, 24, 790); g.restore();
  }
  tearDone() { if (this.S.step !== "tear") return; three(); this.stepSplit(); }

  /* ---------------- make · split ---------------- */
  stepSplit() {
    const S = this.S; S.step = "split"; this.stage = STAGES.mat; this.skippable = true;
    if (!this.pastT) { this.pastT = this.finalPast(); this.fut0 = this.futAt(0); }
    this.setHint("分离", "拉住右边的半枚，沿时间缝分开", "缝的齿形来自此刻的日、时、分。左边的半枚留下，右边的半枚上路");
    const world = new World(); world.bounds = { x: 6, y: 96, w: 378, h: 700 };
    const x0 = 195 - (W * SK) / 2, y0 = 300;
    const past = world.add(new Piece("past", x0, y0, 170 * SK, H * SK, 4, 6)); past.nodes.forEach((n) => (n.pin = true)); past.locked = true;
    const fut = world.add(new Piece("fut", x0 + 130 * SK, y0, 170 * SK, H * SK, 4, 6));
    world.perforate(past, past.nx, fut, 0, { strength: 6, seed: S.spec.seed + 7 });
    world.onBreak = (q, left) => { fx.pop(); if (left === 0) setTimeout(() => this.splitDone(), 400); };
    this.world = world; this.past = past; this.fut = fut;
    this.pastClipL = halfPath(this.seam, "past", 0, SK); this.futClipL = halfPath(this.seam, "future", 130, SK);
  }
  drawSplit() {
    const g = this.g; this.world.step();
    drawPiece(g, this.past, this.pastT, { dpr: DPR, clip: this.pastClipL, sx: 0, sy: 0, sw: 170 * 2, sh: H * 2 });
    drawPiece(g, this.fut, this.fut0, { dpr: DPR, clip: this.futClipL, sx: 130 * 2, sy: 0, sw: 170 * 2, sh: H * 2 });
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); drawFibers(g, this.world, inkOf(this.S.spec).paper); g.restore();
  }
  splitDone() {
    if (this.S.step !== "split") return; this.S.step = "post"; this.skippable = true;
    this.S.post = { phase: "stick", fx: this.fut.center()[0], fy: this.fut.center()[1], rot: this.fut.angle(), s: SK, stuck: 0, fly: 0, t0: performance.now(), px: this.past.center()[0], py: this.past.center()[1], squish: 0 };
    this.setHint("寄出", "把右边的半枚贴到信封右上角", "左边的半枚收进存根簿；贴好后按住贴紧，再往上滑");
  }
  box() { return { x: ENV.x + ENV.w / 2 - 44, y: ENV.y - ENV.h / 2 + 62, s: 0.3 }; }
  addressLines() {
    const L = this.letter(); const t = L.trigger;
    if (t.kind === "date") { const d = new Date(t.at); return [`${d.getMonth() + 1}月${d.getDate()}日 的我`, "到那天抵达"]; }
    return [`${(t.kind === "item" ? t.label : t.text).slice(0, 12)}时的我`, "发生时由你确认，信才抵达"];
  }
  drawEnvelope(x, y, s, a = 1, rot = 0) {
    const g = this.g; g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.globalAlpha = a; g.translate(x, y); g.rotate(rot); g.scale(s, s);
    g.save(); g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 24; g.shadowOffsetY = 10; g.fillStyle = "#ece5d5"; g.fillRect(-ENV.w / 2, -ENV.h / 2, ENV.w, ENV.h); g.restore();
    const [a1, a2] = this.addressLines();
    g.fillStyle = "#9a978e"; g.font = '11px "Noto Sans SC", sans-serif'; g.fillText("致", -ENV.w / 2 + 22, 18);
    g.fillStyle = "#151513"; g.font = '600 18px "Noto Sans SC", sans-serif'; g.fillText(a1, -ENV.w / 2 + 22, 44);
    g.fillStyle = "#9a978e"; g.font = '10px "Noto Sans SC", sans-serif'; g.fillText(a2, -ENV.w / 2 + 22, 64);
    g.strokeStyle = "rgba(0,0,0,.15)"; g.setLineDash([3, 3]); g.strokeRect(ENV.w / 2 - 44 - 30, -ENV.h / 2 + 62 - 60, 60, 120); g.setLineDash([]);
    g.restore();
  }
  drawPost(t, dt) {
    const P = this.S.post, g = this.g; const B = this.box();
    if (P.phase === "stick" && !P.dragging) { P.rot *= 0.88; P.fx += (clamp(P.fx, 90, 300) - P.fx) * 0.15; P.fy += (clamp(P.fy, 200, 380) - P.fy) * 0.15; P.s += (0.7 - P.s) * 0.1; }
    if (P.phase === "press" && P.pressing) { P.stuck = Math.min(1, P.stuck + dt * 2.2); P.squish = 1; if (P.stuck >= 1) { P.phase = "swipe"; P.squish = 0; fx.thump(); this.setHint("寄出", "往上滑，寄出", ""); } } else P.squish = 0;
    if (P.flying) P.fly = Math.min(1, P.fly + dt * 1.4);
    const sk = ease.inOut(clamp((performance.now() - P.t0) / 700));
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.fillStyle = "rgba(255,255,255,.07)"; g.fillRect(16, 700, 110, 110); g.fillStyle = "rgba(233,228,216,.55)"; g.font = '11px "Noto Sans SC", sans-serif'; g.fillText("存根簿", 22, 822); g.restore();
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); const px = lerp(P.px, 62, sk), py = lerp(P.py, 755, sk), ps = lerp(SK, 0.26, sk); g.translate(px, py); g.scale(ps, ps); g.translate(-85, -H / 2); g.save(); g.clip(halfPath(this.seam, "past")); g.drawImage(this.pastT, 0, 0, W, H); g.restore(); g.restore();
    const fly = P.fly; const ey = ENV.y - ease.in(fly) * 700, es = 1 - fly * 0.6, er = -fly * 0.2;
    // the thread it travels along (下文线)
    if (P.phase === "swipe" || fly > 0) { g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.strokeStyle = this.lamp; g.lineWidth = 1.4; g.globalAlpha = fly > 0 ? 1 - fly : 0.5 + 0.5 * Math.sin(t * 4); g.beginPath(); g.moveTo(ENV.x, ENV.y - 120); g.bezierCurveTo(ENV.x + 60, ENV.y - 260, ENV.x + 40, ENV.y - 380, ENV.x - 10, ENV.y - 470); g.stroke(); g.restore(); }
    this.drawEnvelope(ENV.x, ey, es, 1, er);
    let fx_ = P.fx, fy_ = P.fy, fs = P.s, fr = P.rot;
    if (P.phase !== "stick") { fx_ = ENV.x + (B.x - ENV.x) * es; fy_ = ey + (B.y - ENV.y) * es; fs = B.s * es * (1 - 0.05 * P.squish); fr = er; }
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.translate(fx_, fy_); g.rotate(fr); g.scale(fs, fs); g.translate(-215, -H / 2); if (P.phase === "stick" && P.dragging) { g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = 30; g.shadowOffsetY = 20; } g.save(); g.clip(halfPath(this.seam, "future")); g.drawImage(this.fut0, 0, 0, W, H); g.restore(); g.restore();
    if (P.phase === "press") { g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.strokeStyle = this.lamp; g.lineWidth = 2; g.beginPath(); g.arc(B.x, B.y, 46, -Math.PI / 2, -Math.PI / 2 + P.stuck * Math.PI * 2); g.stroke(); g.restore(); }
    if (P.fly >= 1 && !P.gone) { P.gone = true; three(); setTimeout(() => this.alive && this.o.onDone?.({ spec: this.S.spec, print: this.record() }), 300); }
  }

  /* ---------------- arrive ---------------- */
  stepArrive() {
    const l = this.letter(); this.S.spec = { ...l.stamp }; this.seam = seamOf(l.stamp);
    this.S.step = "arrive"; this.stage = STAGES.desk; this.sheet = null; this.skippable = true;
    this.S.arr = { phase: l.postmark ? "mark-done" : "open", t0: performance.now() };
    this.futFull = futureTex(l.stamp, l.print, 1); this.pastT = pastTex(l.stamp, l.print);
    this.S.postmark = l.postmark || null; this.S.reply = l.reply?.text || ""; this.S.replyW = l.reply?.weight || 100;
    if (l.postmark) { this.S.arr.t1 = performance.now() - 1000; this.S.arr.phase = "read"; this.sheet = "read"; this.setHint("", l.title, ""); return; }
    this.setHint("抵达", "点信封，打开它", "");
  }
  futFinal() { const l = this.letter(); return decorate(this.futFull, l.stamp, { postmark: this.S.postmark, reply: this.S.reply ? { text: this.S.reply, weight: this.S.replyW } : null, arrivedAt: l.arrivedAt }); }
  toFut(x, y) { return [(x - AR.cx) / AR.s + 215, (y - AR.cy) / AR.s + H / 2]; }
  drawArrive(t) {
    const A = this.S.arr, g = this.g;
    if (A.phase === "open") { const k = ease.out(clamp((performance.now() - A.t0) / 900)); this.drawEnvelope(ENV.x, lerp(-200, 430, k), 1, 1, 0); return; }
    const k = ease.out(clamp((performance.now() - A.t1) / 700));
    if (k < 1) this.drawEnvelope(ENV.x, lerp(430, 980, k), 1, 1 - k, 0);
    if (!A.final) A.final = this.futFinal();
    const cy = A.phase === "read" || A.phase === "reply" ? 300 : AR.cy;
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.translate(AR.cx, lerp(500, cy, k)); g.scale(AR.s * (A.phase === "read" || A.phase === "reply" ? 0.72 : 1), AR.s * (A.phase === "read" || A.phase === "reply" ? 0.72 : 1)); g.translate(-215, -H / 2); g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 26; g.shadowOffsetY = 12; g.save(); g.clip(halfPath(this.seam, "future")); g.drawImage(A.final, 0, 0, W, H); g.restore(); g.restore();
    if (A.phase === "mark" && A.hover) { g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.strokeStyle = "rgba(233,228,216,.5)"; g.setLineDash([3, 4]); g.beginPath(); g.arc(A.hover[0], A.hover[1], 42 * AR.s, 0, 7); g.stroke(); g.restore(); }
    if (A.slam) { const r = clamp((performance.now() - A.slam) / 500); if (r < 1) { g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.strokeStyle = this.lamp; g.globalAlpha = 1 - r; g.lineWidth = 2; g.beginPath(); g.arc(A.sx, A.sy, 40 + r * 90, 0, 7); g.stroke(); g.restore(); } }
  }
  opened() { const A = this.S.arr; A.phase = "mark"; A.t1 = performance.now(); fx.swish(); this.setHint("邮戳", "点一下邮票，盖上抵达邮戳", "邮戳上是信真正抵达的日期"); }
  marked() { const A = this.S.arr; A.phase = "read"; A.final = null; this.o.onPostmark?.(this.S.postmark); this.sheet = "read"; this.skippable = false; this.setHint("", this.letter().title, ""); }
  startReply() { const A = this.S.arr; A.phase = "reply"; this.sheet = "reply"; this.setHint("回信", "按住按钮，把回信压进去", "按得越久压得越深"); }
  setReply(text) { this.S.reply = text; this.S.arr.final = null; }
  press(on) {
    if (on) { fx.roll(); const tick = () => { if (!this.pressing) return; this.S.replyW = Math.min(760, this.S.replyW + 9); this.S.arr.final = null; if (this.S.replyW < 760) requestAnimationFrame(tick); }; this.pressing = true; requestAnimationFrame(tick); }
    else if (this.pressing) { this.pressing = false; fx.thump(); this.o.onReply?.(this.S.reply, this.S.replyW); }
  }

  /* ---------------- reunion ---------------- */
  stepReunion() {
    const S = this.S; S.step = "reunion"; this.stage = STAGES.desk; this.sheet = null; this.skippable = true; this.ffinal = this.futFinal();
    S.re = { px: 80, py: 700, ps: 0.3, snapped: false, snapT: 0, stitches: 0, done: false, pts: stitchPoints(this.seam) };
    this.setHint("重逢", "把存根里的半枚拖过来", "两条撕口只能和彼此对上");
  }
  toRU(x, y) { return [(x - RU.cx) / RU.s + W / 2, (y - RU.cy) / RU.s + H / 2]; }
  drawReunion(t) {
    const R = this.S.re, g = this.g;
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.translate(RU.cx, RU.cy); g.scale(RU.s, RU.s); g.translate(-W / 2, -H / 2); g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 26; g.shadowOffsetY = 12; g.save(); g.clip(halfPath(this.seam, "future")); g.drawImage(this.ffinal, 0, 0, W, H); g.restore(); g.restore();
    let px = R.px, py = R.py, ps = R.ps;
    if (R.snapped) { const k = ease.out(clamp((performance.now() - R.snapT) / 350)); px = lerp(R.sx, RU.cx, k); py = lerp(R.sy, RU.cy, k); ps = lerp(R.ss, RU.s, k); }
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.translate(px, py); g.scale(ps, ps); g.translate(-W / 2, -H / 2); if (!R.snapped) { g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 26; g.shadowOffsetY = 12; } g.save(); g.clip(halfPath(this.seam, "past")); g.drawImage(this.pastT, 0, 0, W, H); g.restore(); g.restore();
    if (!R.snapped) { g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.translate(RU.cx, RU.cy); g.scale(RU.s, RU.s); g.translate(-W / 2, -H / 2); g.strokeStyle = this.lamp; g.globalAlpha = 0.55; g.setLineDash([4, 5]); g.lineWidth = 1.5; g.beginPath(); this.seam.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.stroke(); g.restore(); }
    if (R.snapped) {
      g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.translate(RU.cx, RU.cy); g.scale(RU.s, RU.s); g.translate(-W / 2, -H / 2);
      const n = R.stitches; g.strokeStyle = this.lamp; g.lineWidth = 1.8; g.shadowColor = this.lamp; g.shadowBlur = R.done ? 10 + 6 * Math.sin(t * 5) : 4;
      g.beginPath(); for (let i = 0; i < n; i++) { const [x, y] = R.pts[i]; const o = i % 2 ? 5 : -5; i ? g.lineTo(x + o, y) : g.moveTo(x + o, y); } g.stroke();
      g.shadowBlur = 0; g.fillStyle = "rgba(20,15,10,.6)"; for (let i = 0; i < n; i++) { const [x, y] = R.pts[i]; g.beginPath(); g.arc(x + (i % 2 ? 5 : -5), y, 1.1, 0, 7); g.fill(); }
      if (!R.done && n < R.pts.length) { const [x, y] = R.pts[n]; g.strokeStyle = "rgba(233,228,216,.7)"; g.setLineDash([2, 3]); g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke(); }
      g.restore();
    }
  }
  reunionDone() { const R = this.S.re; if (R.done) return; R.done = true; bell(); const l = this.letter(); const days = Math.max(1, Math.round(((l.arrivedAt || Date.now()) - new Date(l.sentAt).getTime()) / 864e5)); this.setHint("重逢", `走了 ${days} 天，又是一枚`, ""); this.sheet = "reunited"; this.skippable = false; this.o.onReunite?.(); this.emit(); }

  /* ---------------- skip ---------------- */
  skip() {
    const S = this.S;
    if (S.step === "print") { const P = S.print; P.p = 1; P.pass = 3; P.relief = 12; P.exposure = 1.1; P.wash = 1; P.mis = P.mis.map((m, i) => (i === 1 && !m[0] && !m[1] ? [1.1, -0.7] : m)); this.printDone(); }
    else if (S.step === "tear") this.stepSplit();
    else if (S.step === "split") { this.world.perfs.forEach((q) => (q.broken = true)); this.splitDone(); }
    else if (S.step === "post") { S.post.phase = "swipe"; S.post.flying = true; }
    else if (S.step === "arrive") { if (S.arr.phase === "open") this.opened(); if (!S.postmark) S.postmark = [228, 230, -0.2]; this.marked(); }
    else if (S.step === "reunion") { const R = S.re; R.snapped = true; R.snapT = performance.now(); R.sx = R.px; R.sy = R.py; R.ss = R.ps; R.stitches = R.pts.length; this.reunionDone(); }
  }

  /* ---------------- drawing ---------------- */
  blit(t, cx, cy, s, rot = 0, alpha = 1, shadow = 0.3) { const g = this.g; g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.globalAlpha = alpha; g.translate(cx, cy); g.rotate(rot); g.scale(s, s); if (shadow) { g.shadowColor = `rgba(0,0,0,${shadow})`; g.shadowBlur = 18; g.shadowOffsetY = 8; } g.drawImage(t, -W / 2, -H / 2, W, H); g.restore(); }
  drawBg() {
    const g = this.g, st = this.stage; g.setTransform(DPR, 0, 0, DPR, 0, 0); g.fillStyle = st.bg; g.fillRect(0, 0, SW, SH);
    if (st.glow) { const rg = g.createRadialGradient(195, 330, 10, 195, 360, 420); rg.addColorStop(0, st.glow); rg.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = rg; g.fillRect(0, 0, SW, SH); }
    if (st.grid) { g.strokeStyle = "rgba(255,255,255,.07)"; g.lineWidth = 1; for (let x = 15; x < SW; x += 30) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, SH); g.stroke(); } for (let y = 15; y < SH; y += 30) { g.beginPath(); g.moveTo(0, y); g.lineTo(SW, y); g.stroke(); } }
  }
  frame = (t) => {
    this.raf = 0; if (!this.alive) return; if (document.hidden) return;
    const dt = Math.min(0.05, (t - this.last) / 1000); this.last = t; const T = t / 1000; const S = this.S;
    this.drawBg();
    if (S.step === "compose") this.drawCompose();
    if (S.step === "print") { const P = S.print, m = mediumOf(S.spec);
      if (m === "emboss" && P.holding) { P.relief = Math.min(15, P.relief + dt * 12 * (1 + P.relief / 10)); }
      if (m === "cyanotype" && P.holding && P.exposure < 1.2) P.exposure = Math.min(1.2, P.exposure + dt * 0.5);
      this.drawPrint(); }
    if (S.step === "tear") this.drawTear();
    if (S.step === "split") this.drawSplit();
    if (S.step === "post") this.drawPost(T, dt);
    if (S.step === "arrive") this.drawArrive(T);
    if (S.step === "reunion") this.drawReunion(T);
    this.raf = requestAnimationFrame(this.frame);
  };

  /* ---------------- input ---------------- */
  pos(e) { const r = this.cv.getBoundingClientRect(); return [(e.clientX - r.left) * SW / r.width, (e.clientY - r.top) * SH / r.height]; }
  bind() {
    const cv = this.cv;
    const down = (e) => {
      const [x, y] = this.pos(e); this.down = { x, y, lx: x, ly: y }; try { cv.setPointerCapture(e.pointerId); } catch { /* */ }
      const S = this.S;
      if (S.step === "compose" && S.drawing) { const [px, py] = this.toPlate(x, y); S.spec.doodle = S.spec.doodle || []; S.spec.doodle.push({ pts: [[px, py]], w: 7, layer: "tone", v: 0.95 }); S.spec.doodleV = (S.spec.doodleV || 0) + 1; this.prevDirty = true; }
      if (S.step === "print") { const P = S.print, m = mediumOf(S.spec);
        if (m === "riso" && P.pass < 3) { P.drum = x; P.path = [[x, y]]; }
        if (m === "emboss" || m === "cyanotype") { P.holding = true; P.hx = x; P.hy = y; if (m === "cyanotype" && P.exposure > 0.9) P.holding = false; if (m === "emboss") navigator.vibrate?.(3); } }
      if (S.step === "tear" || S.step === "split") this.world.grab(x, y);
      if (S.step === "post") { const P = S.post; if (P.phase === "stick" && Math.hypot(x - P.fx, y - P.fy) < 120) { P.dragging = true; P.ox = P.fx - x; P.oy = P.fy - y; } if (P.phase === "press") P.pressing = true; }
      if (S.step === "arrive") { const A = S.arr; if (A.phase === "open") this.opened(); else if (A.phase === "mark") { const [lx, ly] = this.toFut(x, y); if (lx > 150 && lx < 300 && ly > 0 && ly < H) { S.postmark = [lx, ly, -0.3 + Math.random() * 0.4]; A.final = null; A.slam = performance.now(); A.sx = x; A.sy = y; fx.thump(); setTimeout(() => this.marked(), 700); } } }
      if (S.step === "reunion") { const R = S.re; if (!R.snapped && Math.hypot(x - R.px, y - R.py) < 90) { R.drag = true; R.ox = R.px - x; R.oy = R.py - y; } }
    };
    const move = (e) => {
      const [x, y] = this.pos(e); const S = this.S;
      if (S.step === "arrive" && S.arr.phase === "mark") S.arr.hover = [x, y];
      if (S.step === "print") { const P = S.print, m = mediumOf(S.spec); if (m === "emboss" && !P.holding && P.relief > 0) P.light = [(x - PR.cx) / 200, (y - PR.cy) / 300, 0.6]; }
      const d = this.down; if (!d) return;
      if (S.step === "compose" && S.drawing) { const st = S.spec.doodle[S.spec.doodle.length - 1]; st.pts.push(this.toPlate(x, y)); S.spec.doodleV++; this.prevDirty = true; }
      if (S.step === "print") { const P = S.print, m = mediumOf(S.spec);
        if (m === "intaglio" && !P.done) { const top = PR.cy - H * PR.s / 2; const np = clamp((y - top) / (H * PR.s)); if (np > P.p) { if (Math.floor(np * 12) > Math.floor(P.p * 12)) fx.roll(); P.p = np; } if (P.p >= 0.999) this.printDone(); }
        if (m === "riso" && P.drum != null && P.pass < 3) { P.drum = Math.max(P.drum, x); P.path.push([x, y]); if (Math.random() < 0.15) fx.roll(); }
        if (m === "emboss" || m === "cyanotype") { P.hx = x; P.hy = y; }
        if (m === "cyanotype" && P.exposure > 0.9 && P.wash < 1) { const dd = Math.hypot(x - d.lx, y - d.ly); P.wash = Math.min(1, P.wash + dd / 1400); P.drops = P.drops || []; if (Math.random() < 0.3) P.drops.push([x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 30, 2 + Math.random() * 6]); if (P.drops.length > 60) P.drops.shift(); if (Math.random() < 0.06) fx.swish(); if (P.wash >= 1) this.printDone(); } }
      if (S.step === "tear" || S.step === "split") this.world.move(x, y);
      if (S.step === "post") { const P = S.post; if (P.dragging) { P.fx = x + P.ox; P.fy = y + P.oy; const B = this.box(); P.s = lerp(SK, B.s, clamp(1 - Math.hypot(P.fx - B.x, P.fy - B.y) / 300)); P.rot *= 0.95; } if (P.phase === "swipe" && d.y - y > 30) P.swiping = Math.min(1, (d.y - y) / 160); }
      if (S.step === "reunion") { const R = S.re; if (R.drag) { R.px = x + R.ox; R.py = y + R.oy; R.ps = lerp(0.3, RU.s, clamp(1 - Math.hypot(R.px - RU.cx, R.py - RU.cy) / 400)); if (Math.hypot(R.px - RU.cx, R.py - RU.cy) < 26) { R.drag = false; R.snapped = true; R.snapT = performance.now(); R.sx = R.px; R.sy = R.py; R.ss = R.ps; three(); this.setHint("缝合", "沿着缝从上往下划", "每划过一个针位，缝上一针"); } }
        else if (R.snapped && !R.done) { const [lx, ly] = this.toRU(x, y); for (let k = 0; k < 3; k++) { const nx = R.pts[R.stitches]; if (nx && Math.hypot(lx - nx[0], ly - nx[1]) < 18) { R.stitches++; fx.stitch(); if (R.stitches >= R.pts.length) { this.reunionDone(); break; } } } } }
      d.lx = x; d.ly = y;
    };
    const up = () => {
      const S = this.S;
      if (S.step === "print") { const P = S.print, m = mediumOf(S.spec);
        if (m === "riso" && P.drum != null && P.pass < 3) { if (P.drum > PR.cx + W * PR.s / 2) {
            const ys = P.path.map((q) => q[1]); const mean = ys.reduce((a, b) => a + b, 0) / ys.length; const dev = Math.sqrt(ys.reduce((a, b) => a + (b - mean) ** 2, 0) / ys.length); const slope = (P.path[P.path.length - 1][1] - P.path[0][1]) / Math.max(1, P.path[P.path.length - 1][0] - P.path[0][0]);
            const mis = [clamp(slope * 8, -3.5, 3.5), clamp(dev / 12, 0, 3.5) * (P.pass % 2 ? -1 : 1)]; P.mis[2 - P.pass] = mis; S.spec.misreg = P.mis[1];
            P.pass++; fx.thump(); P.drum = null; if (P.pass >= 3) this.printDone(); else this.setHint(`孔版 · 第 ${P.pass + 1} 块版`, "再从左往右推一次", `上一块版的套印偏差 ${Math.hypot(mis[0], mis[1]).toFixed(1)} 像素`); } else P.drum = null; }
        if (m === "emboss" && P.holding) { P.holding = false; if (P.relief > 3) { fx.thump(); this.printDone(); } }
        if (m === "cyanotype" && P.holding) { P.holding = false; if (P.exposure > 0.9) this.setHint("蓝晒", "来回擦洗，显出蓝色", "未洗的蓝晒是黄绿色；洗掉多余的感光液后才变成普鲁士蓝"); } }
      if (S.step === "tear" || S.step === "split") this.world.release();
      if (S.step === "post") { const P = S.post; if (P.dragging) { P.dragging = false; const B = this.box(); if (Math.hypot(P.fx - B.x, P.fy - B.y) < 60) { P.phase = "press"; fx.pop(); this.setHint("寄出", "按住邮票，贴紧", ""); } } if (P.phase === "press") P.pressing = false; if (P.phase === "swipe" && P.swiping > 0.5) { P.flying = true; fx.swish(); } }
      if (S.step === "reunion") S.re.drag = false;
      this.down = null;
    };
    cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    this.unbind = () => { cv.removeEventListener("pointerdown", down); cv.removeEventListener("pointermove", move); cv.removeEventListener("pointerup", up); cv.removeEventListener("pointercancel", up); };
  }
}
export { seriesName, daysBetween };
