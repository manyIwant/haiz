/**
 * 下文 · 时数字 that roll. Every digit is a column of 0–9 behind a one-digit window. When the value
 * changes, each column turns forward to its new digit and stops exactly on it (no overshoot: a
 * number must never read wrong for a frame after it lands). On first appearance the columns spin
 * up from 0, lower-order digits further, right to left — so a number arrives the way a counter
 * does, and the layout never moves because every column is already there at its final width.
 *
 * Interrupting is natural: a new value retargets from wherever the column is. At intensity 0 (or
 * reduced motion) the digits are simply set.
 */
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { clock } from "../kernel/motion";

type Props = {
  value: string;
  /** spin up from zero the first time it is shown */
  arrive?: boolean;
  /** delay before the first spin (ms), to sequence several numbers */
  delay?: number;
  className?: string;
  style?: CSSProperties;
  label?: string;
};

const REP = 3; // strip repeats 0–9 three times so a forward turn never needs to jump mid-motion

export function Roll({ value, arrive = true, delay = 0, className, style, label }: Props) {
  const box = useRef<HTMLSpanElement>(null);
  const prev = useRef<string | null>(null);
  const chars = [...value];

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const still = clock.intensity < 0.04;
    const scale = 1 / Math.max(0.1, clock.scale);
    const cols = [...el.querySelectorAll<HTMLElement>(".roll-col")];
    const old = prev.current;
    const digitsLeft = (i: number) => chars.slice(i + 1).filter((c) => /\d/.test(c)).length; // 0 = rightmost
    cols.forEach((col) => {
      const i = Number(col.dataset.i);
      const strip = col.firstElementChild as HTMLElement;
      const to = Number(chars[i]);
      const cur = Number(col.dataset.pos ?? "NaN");
      const first = old === null || !Number.isFinite(cur);
      if (still || (first && !arrive)) {
        strip.style.transition = "none";
        strip.style.transform = `translateY(${-(10 + to)}em)`;
        col.dataset.pos = String(10 + to);
        return;
      }
      // retarget from where the column visibly is (a turn may be interrupted halfway)
      let from = 0;
      if (!first) {
        const em = parseFloat(getComputedStyle(strip).fontSize) || 16;
        const m = new DOMMatrixReadOnly(getComputedStyle(strip).transform === "none" ? undefined : getComputedStyle(strip).transform);
        from = -m.m42 / em;
        if (!Number.isFinite(from)) from = cur;
      }
      from = ((from % 10) + 10) % 10;
      (col as any).__done && strip.removeEventListener("transitionend", (col as any).__done);
      let target = 10 + to;
      if (first) { if (digitsLeft(i) === 0) target += 10; }
      else { if (target <= from) target += 10; if (target - from > 9.999) target -= 10; if (Math.abs(target - from) < 0.001) return; }
      const steps = target - from;
      const dur = (first ? 880 + steps * 16 : 360 + steps * 30) * scale;
      const wait = (first ? delay + digitsLeft(i) * 46 : 0) * scale;
      strip.style.transition = "none";
      strip.style.transform = `translateY(${-from}em)`;
      void strip.offsetHeight;
      strip.style.transition = `transform ${Math.max(200, dur).toFixed(0)}ms cubic-bezier(.18,.72,.16,1) ${wait.toFixed(0)}ms`;
      strip.style.transform = `translateY(${-target}em)`;
      col.dataset.pos = String(target);
      // after landing, fold back into the middle band without motion so the next turn has room
      const done = () => { strip.removeEventListener("transitionend", done); (col as any).__done = null; strip.style.transition = "none"; strip.style.transform = `translateY(${-(10 + to)}em)`; col.dataset.pos = String(10 + to); };
      (col as any).__done = done;
      strip.addEventListener("transitionend", done);
    });
    prev.current = value;
  }, [value]);

  return (
    <span ref={box} className={"roll" + (className ? " " + className : "")} style={style} role="text" aria-label={label ?? value}>
      {chars.map((c, i) => /\d/.test(c)
        ? <span key={i + ":" + chars.length} className="roll-col" data-i={i} aria-hidden="true"><span className="roll-strip">{Array.from({ length: 10 * REP }, (_, k) => <span key={k}>{k % 10}</span>)}</span></span>
        : <span key={i + c} className="roll-sep" aria-hidden="true">{c}</span>)}
    </span>
  );
}
