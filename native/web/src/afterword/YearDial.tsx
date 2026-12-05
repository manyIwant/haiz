/**
 * 下文 · 年轮. One year on one dial, starting at 1 September at twelve o'clock and running clockwise.
 * The dotted field reaches as far as Haikou's day is long on that date, so it swells toward June and
 * draws in toward the winter solstice: the seasons, without a word. The bold dots are this
 * semester's weeks (hollow for the mid-term); the one detached warm dot is today.
 */
import { useEffect, useRef } from "react";
import { now as clockNow, teachingWeek } from "../app/time";
import type { CampusItem } from "../domain/model";
import { dayLength, semesterStart } from "./seasons";
export { dayLength, semesterStart };

const TAU = Math.PI * 2;
const YEAR = 365.2422;

export const WEEKS = 20;

/** the mid-term's teaching week, from the earliest active 期中 exam, if there is one */
export function midtermWeek(items: CampusItem[]) {
  const ex = items.filter((i) => i.kind === "exam" && i.status === "active" && i.when?.start && /期中/.test(i.title)).map((i) => i.when!.start!).sort()[0];
  return ex ? teachingWeek(new Date(ex.slice(0, 10) + "T12:00")) : null;
}

/** how many things were written down in each teaching week of this semester */
export function weekWeights(items: CampusItem[], n = clockNow()) {
  const s0 = semesterStart(n).getTime();
  const out = new Array(WEEKS).fill(0);
  for (const i of items) {
    if (i.status === "cancelled") continue;
    const d = new Date(i.createdAt);
    if (d > n || semesterStart(d).getTime() !== s0) continue;
    const w = teachingWeek(d);
    if (w >= 1 && w <= WEEKS) out[w - 1]++;
  }
  return out;
}

type Props = { weeks: number; week: number; mid: number | null; size?: number; /** what each week kept: a past dot grows with it */ weights?: number[]; /** a past week was pointed at (or null when let go) */ onPick?: (i: number | null) => void };

export function YearDial({ weeks, week, mid, size = 216, weights, onPick }: Props) {
  const wkey = weights?.join(",") ?? "";
  const ref = useRef<HTMLCanvasElement>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);

    const today = clockNow();
    const sep1 = semesterStart(today);
    const firstMon = new Date(sep1);
    while (firstMon.getDay() !== 1) firstMon.setDate(firstMon.getDate() + 1);
    const ang = (d: Date) => ((d.getTime() - sep1.getTime()) / 864e5 / YEAR) * TAU - Math.PI / 2;
    const dateAt = (a: number) => new Date(sep1.getTime() + ((a / TAU) * YEAR) * 864e5);

    const R = size / 2;
    const rIn = R * 0.47;          // the bold ring
    const r0 = rIn + R * 0.09;      // the field starts a breath outside it
    const rOut = R - 3;
    // day length → how far the field reaches. Haikou runs about 10.8 h to 13.2 h (sunrise to sunset, no refraction).
    const reach = (a: number) => {
      const t = Math.max(0, Math.min(1, (dayLength(dateAt(a + Math.PI / 2)) - 10.75) / (13.25 - 10.75)));
      return r0 + (rOut - r0) * (0.34 + 0.66 * t);
    };

    // precompute the field once
    const step = Math.max(4.6, R * 0.05);
    const field: { x: number; y: number; r: number; a: number }[] = [];
    for (let r = r0, k = 0; r <= rOut; r += step, k++) {
      const n = Math.round((TAU * r) / step);
      const f = (r - r0) / (rOut - r0);
      const off = (k % 2) * 0.5;   // stagger alternate rings so the field reads as grain, not spokes
      for (let j = 0; j < n; j++) {
        const a = ((j + off) / n) * TAU - Math.PI / 2;
        const lim = reach(a);
        if (r > lim) continue;
        const edge = Math.max(0, Math.min(1, (lim - r) / (step * 2.2)));   // soften the outline
        field.push({ x: R + Math.cos(a) * r, y: R + Math.sin(a) * r, r: 1.15 - 0.4 * f, a: (0.62 - 0.26 * f) * (0.3 + 0.7 * edge) });
      }
    }

    const weekDots = Array.from({ length: weeks }, (_, i) => {
      const d = new Date(firstMon);
      d.setDate(d.getDate() + i * 7 + 3);   // the middle of the week
      const a = ang(d);
      return { x: R + Math.cos(a) * rIn, y: R + Math.sin(a) * rIn, i };
    });
    const ta = ang(today);
    const lamp = { x: R + Math.cos(ta) * (rIn - R * 0.12), y: R + Math.sin(ta) * (rIn - R * 0.12) };

    const css = () => {
      const s = getComputedStyle(cv);
      const v = (n: string, f: string) => s.getPropertyValue(n).trim() || f;
      return { ink: v("--ink", "#1b1f1c"), ink3: v("--ink-3", "#7f8781"), line: v("--line-3", "rgba(27,31,28,.24)"), lamp: v("--lamp", "#c98a2b") };
    };

    let col = css();
    let pick: number | null = null;
    const draw = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const front = r0 + (rOut - r0 + step) * t;
      ctx.fillStyle = col.ink3;
      for (const p of field) {
        const dr = Math.hypot(p.x - R, p.y - R);
        if (dr > front) continue;
        ctx.globalAlpha = p.a * Math.min(1, (front - dr) / (step * 3));
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
      for (const w of weekDots) {
        const past = w.i < week - 1, isNow = w.i === week - 1, isMid = mid != null && w.i === mid - 1;
        const n = weights?.[w.i] ?? 0;
        const rr = (past || isNow) ? 2.1 + Math.min(2.4, Math.sqrt(n) * 0.85) : 2.1;
        ctx.beginPath(); ctx.arc(w.x, w.y, rr, 0, TAU);
        if (isMid && !past && !isNow) { ctx.lineWidth = 1.2; ctx.strokeStyle = col.ink; ctx.stroke(); }
        else { ctx.fillStyle = past || isNow ? col.ink : col.line; ctx.fill(); }
        if (w.i === pick) { ctx.beginPath(); ctx.arc(w.x, w.y, rr + 3.5, 0, TAU); ctx.lineWidth = 1; ctx.strokeStyle = col.ink; ctx.stroke(); }
      }
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.fillStyle = col.lamp;
      ctx.beginPath(); ctx.arc(lamp.x, lamp.y, 3.6, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    };

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, done = still;
    if (still) draw(1);
    else {
      const t0 = performance.now(), D = 900;
      const tick = (n: number) => {
        const x = Math.min(1, (n - t0) / D);
        draw(1 - Math.pow(1 - x, 3));
        if (x < 1) raf = requestAnimationFrame(tick); else done = true;
      };
      raf = requestAnimationFrame(tick);
    }

    const redraw = () => { col = css(); if (done) draw(1); };

    // point at a past week to read what it kept; the page's leader answers, the dial only marks it
    const setPick = (i: number | null) => { if (i === pick) return; pick = i; if (done) draw(1); pickRef.current?.(i); };
    const at = (e: PointerEvent) => {
      const b = cv.getBoundingClientRect();
      const x = e.clientX - b.left - R, y = e.clientY - b.top - R, r = Math.hypot(x, y);
      if (r < rIn - R * 0.22 || r > rOut + 4) return null;
      const a = Math.atan2(y, x);
      let best: number | null = null, bd = 0.09;   // about five weeks' worth of arc either side is too far
      for (const w of weekDots) {
        if (w.i > week - 1) break;
        const wa = Math.atan2(w.y - R, w.x - R);
        const d = Math.abs(Math.atan2(Math.sin(a - wa), Math.cos(a - wa)));
        if (d < bd) { bd = d; best = w.i; }
      }
      return best;
    };
    const onMove = (e: PointerEvent) => { if (e.pointerType === "mouse" || e.buttons) setPick(at(e)); };
    const onDown = (e: PointerEvent) => setPick(at(e));
    const onLeave = (e: PointerEvent) => { if (e.pointerType === "mouse") setPick(null); };
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointerleave", onLeave);
    const mo = new MutationObserver(() => requestAnimationFrame(redraw));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", redraw);
    return () => { cancelAnimationFrame(raf); mo.disconnect(); mq.removeEventListener("change", redraw); cv.removeEventListener("pointermove", onMove); cv.removeEventListener("pointerdown", onDown); cv.removeEventListener("pointerleave", onLeave); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weeks, week, mid, size, wkey]);

  return <canvas ref={ref} className="ydial" style={{ width: size, height: size, touchAction: "pan-y" }} aria-hidden="true" />;
}
