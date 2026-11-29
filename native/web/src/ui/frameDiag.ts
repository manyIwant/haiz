/**
 * 慢帧诊断 · a scripted A/B run for the RenderThread stalls seen on the vivo S10 (Native 004).
 *
 * The same page is scrolled the same way (constant speed, down then up) once per phase, and the
 * window's own FrameMetrics are collected per phase, split by stage. Each phase removes ONE suspect
 * for its few seconds only, then restores it: the glass is never replaced in normal use, this only
 * tells us which layer costs the time. Phases:
 *   base         as shipped
 *   no-glass     every backdrop-filter off            (is it the frosted glass?)
 *   no-shadow    box-shadow / CSS filter off          (soft shadows re-rastered at DPR 3?)
 *   no-svgfx     the liquid drops' SVG lighting off   (filter primitives?)
 *   no-blend     mix-blend-mode off                   (blend layers force extra surfaces)
 *   no-preraster WebView offscreen pre-raster off     (rastering tiles beyond the viewport)
 *   idle         no scrolling at all                  (does anything redraw by itself?)
 *   base-again   as shipped (drift / heat check)
 */
import { HaizNative, isNative, saveText, type NativeFrames } from "../platform/native";

export type Phase = { id: string; label: string; css?: string; native?: { offscreenPreRaster: boolean }; idle?: boolean };
export const PHASES: Phase[] = [
  { id: "base", label: "原样" },
  { id: "no-glass", label: "去掉背景模糊", css: "*,*::before,*::after{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}" },
  { id: "no-shadow", label: "去掉阴影与滤镜", css: "*,*::before,*::after{box-shadow:none!important;filter:none!important}" },
  { id: "no-svgfx", label: "去掉液滴光照", css: ".drop-skin,.drop-shadow{display:none!important}" },
  { id: "no-blend", label: "去掉混合模式", css: "*,*::before,*::after{mix-blend-mode:normal!important}" },
  { id: "no-preraster", label: "关闭离屏预栅格化", native: { offscreenPreRaster: false } },
  { id: "idle", label: "静止不滚动", idle: true },
  { id: "base-again", label: "原样（复测）" },
];
let busy = false;
/** the perf panel must not drain FrameMetrics while a diagnosis is collecting them */
export const diagBusy = () => busy;
export type PhaseResult = { id: string; label: string; rafP50: number; rafP95: number; rafWorst: number; native: NativeFrames | null; scroller: string; px: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function scroller(): HTMLElement {
  const cands = [...document.querySelectorAll<HTMLElement>("main, .app-col, .page, [data-scroll], body *")].filter((e) => { const s = getComputedStyle(e); return e.scrollHeight > e.clientHeight + 200 && /(auto|scroll)/.test(s.overflowY); });
  return cands.sort((a, b) => b.clientHeight - a.clientHeight)[0] ?? (document.scrollingElement as HTMLElement);
}

/** runs every phase on the current page; `onStep` reports progress for the panel */
export async function runFrameDiag(onStep: (i: number, p: Phase) => void, secs = 5): Promise<{ results: PhaseResult[]; file?: string }> {
  const el = scroller(), start = el.scrollTop, range = Math.max(0, el.scrollHeight - el.clientHeight);
  const style = document.createElement("style"); document.head.appendChild(style);
  const results: PhaseResult[] = [];
  busy = true;
  if (isNative()) await HaizNative.frameStart().catch(() => {});
  try {
    for (let i = 0; i < PHASES.length; i++) {
      const p = PHASES[i]; onStep(i, p);
      style.textContent = p.css ?? "";
      if (p.native && isNative()) await HaizNative.webSetting(p.native).catch(() => {});
      el.scrollTop = 0; await sleep(700);
      if (isNative()) await HaizNative.frames().catch(() => null); // drop the settle frames
      const iv: number[] = []; let last = performance.now(), dir = 1, px = 0;
      const speed = 1400; // CSS px per second, about a brisk fling
      await new Promise<void>((res) => {
        const t0 = performance.now();
        const f = (now: number) => {
          const dt = now - last; last = now; iv.push(dt);
          if (!p.idle && range > 0) { const d = (speed * dt) / 1000 * dir; el.scrollTop += d; px += Math.abs(d); if (el.scrollTop >= range - 1) dir = -1; else if (el.scrollTop <= 0) dir = 1; }
          if (now - t0 < secs * 1000) requestAnimationFrame(f); else res();
        };
        requestAnimationFrame(f);
      });
      const native = isNative() ? await HaizNative.frames().catch(() => null) : null;
      iv.shift(); iv.sort((a, b) => a - b);
      const q = (x: number) => +(iv[Math.min(iv.length - 1, Math.floor(x * iv.length))] ?? 0).toFixed(1);
      results.push({ id: p.id, label: p.label, rafP50: q(0.5), rafP95: q(0.95), rafWorst: q(0.999), native, scroller: (el.className || el.tagName).toString().slice(0, 40), px: Math.round(px) });
      style.textContent = "";
      if (p.native && isNative()) await HaizNative.webSetting({ offscreenPreRaster: true }).catch(() => {});
    }
  } finally {
    style.remove(); el.scrollTop = start; busy = false;
    if (isNative()) { await HaizNative.webSetting({ offscreenPreRaster: true }).catch(() => {}); }
  }
  const report = { format: "haiz-frame-diag", version: 1, at: new Date().toISOString(), ua: navigator.userAgent, route: location.hash, screen: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
    device: isNative() ? await HaizNative.info().catch(() => null) : null, secsPerPhase: secs, results };
  let file: string | undefined;
  try { file = await saveText(`haiz-frame-diag-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`, JSON.stringify(report, null, 1)); } catch { /* cancelled */ }
  return { results, file };
}
