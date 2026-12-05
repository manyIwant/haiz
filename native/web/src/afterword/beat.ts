/**
 * 下文 · 三拍. The one signature of confirmation: 预 90 ms (gather) → 动 180 ms (travel along the
 * thread) → 续 420 ms (land, settle). Sound tick · tick · tok; touch light · light · medium.
 * Used only where something becomes true: a candidate confirmed, an item done, a letter posted,
 * a letter arrived. Never on ordinary navigation.
 */
import { clock } from "../kernel/motion";
import { getState } from "../app/store";

export const BEAT = { pre: 90, move: 180, land: 420 } as const;
export const BEAT_TOTAL = BEAT.pre + BEAT.move + BEAT.land;

let ac: AudioContext | null = null;
function ctx(): AudioContext | null {
  try {
    if (!ac) { const C = (window as any).AudioContext || (window as any).webkitAudioContext; if (!C) return null; ac = new C(); }
    if (ac!.state === "suspended") void ac!.resume();
    return ac;
  } catch { return null; }
}
function blip(a: AudioContext, when: number, freq: number, dur: number, gain: number, type: OscillatorType = "sine", bend = 0) {
  const o = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter();
  o.type = type; o.frequency.setValueAtTime(freq, when);
  if (bend) o.frequency.exponentialRampToValueAtTime(freq * bend, when + dur);
  f.type = "lowpass"; f.frequency.value = 3200;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(gain, when + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  o.connect(f).connect(g).connect(a.destination);
  o.start(when); o.stop(when + dur + 0.02);
}
const soundOn = () => getState().sound !== false;
const vib = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* not allowed */ } };

/** the confirmation chord: sound + touch, in the three beats */
export function three() {
  if (soundOn()) {
    const a = ctx();
    if (a) {
      const t = a.currentTime + 0.01, s = 1 / Math.max(0.3, clock.scale);
      blip(a, t, 2400, 0.03, 0.04, "triangle");
      blip(a, t + 0.09 * s, 2900, 0.03, 0.05, "triangle");
      blip(a, t + 0.27 * s, 420, 0.16, 0.18, "sine", 0.6);
      blip(a, t + 0.27 * s, 1260, 0.05, 0.04, "triangle", 0.8);
    }
  }
  vib([6, 84, 6, 174, 18]);
}
/** a light acknowledgement (a step taken, a perforation breaking) */
export function tick() { if (soundOn()) { const a = ctx(); if (a) blip(a, a.currentTime + 0.005, 1800, 0.035, 0.03, "triangle"); } vib(5); }
/** two notes: something arrived (a letter, the end of a focus session) */
export function bell() {
  if (soundOn()) { const a = ctx(); if (a) { const t = a.currentTime + 0.01; blip(a, t, 784, 0.9, 0.07); blip(a, t, 1568, 0.5, 0.02); blip(a, t + 0.32, 988, 1.2, 0.07); blip(a, t + 0.32, 1976, 0.6, 0.02); } }
  vib([10, 120, 18]);
}
/** a filtered noise burst (paper, rollers, stamps) */
export function noise(dur: number, f0: number, f1: number, gain: number, q = 1.2) {
  if (!soundOn()) return;
  const a = ctx(); if (!a) return;
  try {
    const len = Math.max(1, Math.floor(a.sampleRate * dur)), b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const s = a.createBufferSource(); s.buffer = b;
    const f = a.createBiquadFilter(); f.type = "bandpass"; f.Q.value = q;
    f.frequency.setValueAtTime(f0, a.currentTime); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), a.currentTime + dur);
    const g = a.createGain(); g.gain.value = gain * 0.35;
    s.connect(f).connect(g).connect(a.destination); s.start();
  } catch { /* audio unavailable */ }
}
export const fx = {
  pop() { noise(0.035, 3200, 1800, 0.5, 2); vib(4); },
  thump() { noise(0.22, 140, 60, 1.0); vib(28); },
  roll() { noise(0.12, 500, 700, 0.12); },
  swish() { noise(0.35, 900, 2600, 0.18); },
  stitch() { noise(0.05, 2400, 3000, 0.35, 3); vib(6); },
};

/**
 * Plays the three beats on an element: it gathers (scale .96, weight up), travels a few px along
 * the given direction, and lands with a spring. Interruptible: a second call cancels the first.
 */
export function beatOn(el: Element | null, dir: [number, number] = [6, -2]) {
  if (!el || clock.intensity < 0.04 || !(el as HTMLElement).animate) return;
  const s = 1 / Math.max(0.1, clock.scale);
  (el as any).__beat?.cancel?.();
  const [dx, dy] = dir;
  (el as any).__beat = (el as HTMLElement).animate([
    { transform: "translate(0,0) scale(1)", offset: 0 },
    { transform: "translate(0,0) scale(.965)", offset: BEAT.pre / BEAT_TOTAL },
    { transform: `translate(${dx}px,${dy}px) scale(1.01)`, offset: (BEAT.pre + BEAT.move) / BEAT_TOTAL, easing: "cubic-bezier(.2,1.3,.35,1)" },
    { transform: "translate(0,0) scale(1)", offset: 1 },
  ], { duration: BEAT_TOTAL * s, easing: "cubic-bezier(.4,0,.6,1)" });
}
