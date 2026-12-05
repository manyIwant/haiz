/**
 * 下文 · numerals that roll — the way a counter mechanism moves, not a slot machine.
 *
 * Every digit is a column of 0–9 behind a one-digit window. What decides the motion:
 *
 *   direction  the whole number's direction. A countdown going 54 → 53 turns its columns BACK one
 *              step; it never spins forward through 4-5-6-7-8-9-0-1-2-3 to get there (the bug in
 *              afterword.1). Each column takes the shortest turn in that direction.
 *   magnitude  a one-step change is a short, quiet step (≈180 ms); a change of several steps travels
 *              further but is capped (≤ 460 ms), so a big jump never becomes a show.
 *   arrival    only the first appearance may count up from zero, low digits a little further, and
 *              only when the number is the point of the screen (`arrive`).
 *   quiet      for values that change every second (a running timer): no travel at all, the digit
 *              is set — the change is visible, the motion is not.
 *
 * Interrupting is natural: a new value retargets from wherever the column visibly is. Under
 * reduced motion (clock intensity ≈ 0) digits are simply set. The layout never moves: every column
 * is already at its final width, and the label carries the value for screen readers.
 */
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { clock } from "../kernel/motion";
import { turnTarget, turnDuration } from "./motionmath";

type Props = {
  value: string;
  /** count up from zero the first time it is shown (only for the one number a screen is about) */
  arrive?: boolean;
  /** delay before the first count (ms), to sequence several numbers */
  delay?: number;
  /** a value that changes every second: set digits without travel */
  quiet?: boolean;
  className?: string;
  style?: CSSProperties;
  label?: string;
};

const REP = 3; // the strip repeats 0–9 three times; a column rests in the middle band
const num = (s: string) => { const d = s.replace(/\D/g, ""); return d ? Number(d) : NaN; };

export function Roll({ value, arrive = false, delay = 0, quiet = false, className, style, label }: Props) {
  const box = useRef<HTMLSpanElement>(null);
  const prev = useRef<string | null>(null);
  const chars = [...value];

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const still = clock.intensity < 0.04;
    const scale = 1 / Math.max(0.1, clock.scale);
    const old = prev.current;
    const sameShape = old !== null && old.length === value.length;
    const a = old === null ? NaN : num(old), b = num(value);
    const down = sameShape && Number.isFinite(a) && Number.isFinite(b) && b < a;
    const digitsRight = (i: number) => chars.slice(i + 1).filter((c) => /\d/.test(c)).length; // 0 = rightmost
    el.querySelectorAll<HTMLElement>(".roll-col").forEach((col) => {
      const i = Number(col.dataset.i);
      const strip = col.firstElementChild as HTMLElement;
      const to = Number(chars[i]);
      const rest = 10 + to;
      const known = Number.isFinite(Number(col.dataset.pos));
      const first = old === null || !known;
      const set = () => { strip.style.transition = "none"; strip.style.transform = `translateY(${-rest}em)`; col.dataset.pos = String(rest); };
      const pending = (col as any).__done as (() => void) | null;
      if (pending) { strip.removeEventListener("transitionend", pending); (col as any).__done = null; }
      if (still || quiet || (first && !arrive)) { set(); return; }

      // where the column visibly is now (a turn may have been interrupted halfway)
      let from = 10;
      if (!first) {
        const cs = getComputedStyle(strip);
        const em = parseFloat(cs.fontSize) || 16;
        const m = cs.transform && cs.transform !== "none" ? new DOMMatrixReadOnly(cs.transform) : null;
        from = m ? -m.m42 / em : Number(col.dataset.pos);
        if (!Number.isFinite(from)) from = Number(col.dataset.pos) || rest;
      }
      let target: number;
      if (first) {
        // arrival: count up from 0, the rightmost column one more turn
        from = 10;
        target = 10 + to + (digitsRight(i) === 0 ? 10 : 0);
      } else {
        target = turnTarget(from, to, down);
        if (Math.abs(target - from) < 0.001) { set(); return; }
        // keep inside the strip: shifting by a whole band is invisible
        while (target < 0.5 || from < 0.5) { target += 10; from += 10; }
        while (target > 10 * REP - 1.5 || from > 10 * REP - 1.5) { target -= 10; from -= 10; }
      }
      const steps = Math.abs(target - from);
      const dur = turnDuration(steps, first) * scale;
      const wait = (first ? delay + digitsRight(i) * 40 : 0) * scale;
      const ease = first ? "cubic-bezier(.18,.72,.16,1)" : "cubic-bezier(.22,1,.36,1)";
      strip.style.transition = "none";
      strip.style.transform = `translateY(${-from}em)`;
      void strip.offsetHeight;
      strip.style.transition = `transform ${dur.toFixed(0)}ms ${ease} ${wait.toFixed(0)}ms`;
      strip.style.transform = `translateY(${-target}em)`;
      col.dataset.pos = String(target);
      // after landing, fold back into the middle band without motion, so the next turn has room
      const done = (e?: TransitionEvent) => { if (e && e.target !== strip) return; strip.removeEventListener("transitionend", done); (col as any).__done = null; set(); };
      (col as any).__done = done;
      strip.addEventListener("transitionend", done);
    });
    prev.current = value;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <span ref={box} className={"roll" + (className ? " " + className : "")} style={style} role="text" aria-label={label ?? value}>
      {chars.map((c, i) => /\d/.test(c)
        ? <span key={i + ":" + chars.length} className="roll-col" data-i={i} aria-hidden="true"><span className="roll-strip">{Array.from({ length: 10 * REP }, (_, k) => <span key={k}>{k % 10}</span>)}</span></span>
        : <span key={i + c} className="roll-sep" aria-hidden="true">{c}</span>)}
    </span>
  );
}
