/**
 * Substance · gesture primitives. Pure functions, tested, used by the Design Lab and meant for the app.
 *
 * They follow what Apple describes in "Designing Fluid Interfaces" (WWDC18 803):
 *  - a spring is specified by damping ratio and response, never by duration;
 *  - start from 100 % damping and allow bounce only when the gesture carries momentum;
 *  - project where a thrown object would come to rest (velocity × a deceleration rate), then pick
 *    the target from the projection, not from where the finger let go;
 *  - boundaries are soft (rubber band), and every animation can be grabbed and redirected.
 */
import type { SpringOpts } from "../kernel/motion";

/** Apple's two design parameters → the kernel's (k, c) for unit mass. response in seconds. */
export function springOf(damping: number, response: number): SpringOpts {
  const w = (2 * Math.PI) / Math.max(0.05, response);
  return { k: w * w, c: 2 * damping * w };
}

/** UIScrollView.DecelerationRate.normal per millisecond. */
export const DECEL_NORMAL = 0.998;
export const DECEL_FAST = 0.99;

/**
 * Where something moving at `v` px/s comes to rest under exponential deceleration `rate` per ms.
 * distance = v/1000 · rate/(1 − rate)
 */
export function project(v: number, rate = DECEL_NORMAL): number {
  return ((v / 1000) * rate) / (1 - rate);
}

/** The resting point among `stops` closest to the projected end of a throw from `x` at `v`. */
export function pickStop(stops: readonly number[], x: number, v: number, rate = DECEL_NORMAL): number {
  const end = x + project(v, rate);
  let best = stops[0];
  for (const s of stops) if (Math.abs(s - end) < Math.abs(best - end)) best = s;
  return best;
}

/** iOS rubber band: past a bound by `over` px, in a container `dim` px long, the content moves this much. */
export function rubber(over: number, dim: number, c = 0.55): number {
  const s = Math.sign(over), o = Math.abs(over);
  return s * (1 - 1 / ((o * c) / Math.max(1, dim) + 1)) * dim;
}

/** Clamp `x` into [lo, hi] with a rubber band outside. */
export function band(x: number, lo: number, hi: number, dim: number): number {
  if (x < lo) return lo + rubber(x - lo, dim);
  if (x > hi) return hi + rubber(x - hi, dim);
  return x;
}

/**
 * Damping to use for a release: critically damped for a tap, a little bounce only for a throw that
 * carries momentum toward the target (WWDC18: Music's Now Playing, 100 % on tap, 80 % on swipe).
 */
export function releaseDamping(v: number, towardTarget: boolean): number {
  if (!towardTarget) return 1;
  const s = Math.min(1, Math.abs(v) / 2400);
  return 1 - 0.2 * s;
}

/** A spring's initial velocity in its own units when a finger hands it off: the finger's px/s. */
export const handoff = (fingerVelocity: number) => fingerVelocity;
