/**
 * 下文 · 光即时间. The paper follows the sun over Haikou (20.04° N, 110.34° E): white at noon,
 * warmer when the sun is low, a little dimmer after dusk. Only the light theme is tinted — a dark
 * theme the reader chose is never overridden — and the change is small enough that nothing has to
 * be re-learned. Recomputed every five minutes; no frame is drawn for it.
 */
import { isDark, getState } from "../app/store";
import { now } from "../app/time";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** NOAA approximation (accurate to a fraction of a degree, enough for colour) */
export function sunElevation(date = now(), lat = 20.04, lon = 110.34) {
  const rad = Math.PI / 180;
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const day = (date.getTime() - start) / 864e5;
  const g = (2 * Math.PI / 365) * (day - 1);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const utcMin = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const ha = ((utcMin + eqt + 4 * lon) / 4 - 180) * rad;
  const cosZ = Math.sin(lat * rad) * Math.sin(decl) + Math.cos(lat * rad) * Math.cos(decl) * Math.cos(ha);
  return 90 - Math.acos(clamp(cosZ, -1, 1)) / rad;
}

export type Daylight = { elev: number; phase: "night" | "dawn" | "day" | "golden" | "dusk"; paper: string; raised: string; sunk: string };
const NOON = [244, 242, 236], WARM = [244, 236, 222], DIM = [236, 235, 230];
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(lerp(v, b[i], t)));
const rgb = (c: number[]) => `rgb(${c.join(" ")})`;

export function daylight(date = now()): Daylight {
  const elev = sunElevation(date);
  const day = clamp((elev + 6) / 12);                      // -6° … 6°: civil twilight → day
  const warm = clamp(1 - Math.abs(elev - 5) / 14) * day;   // low sun is warmer
  const base = mix(NOON, WARM, warm);
  const col = mix(DIM, base, day);
  const am = date.getHours() < 12;
  const phase: Daylight["phase"] = elev < -6 ? "night" : elev < 2 ? (am ? "dawn" : "dusk") : elev < 16 ? (am ? "dawn" : "golden") : "day";
  return { elev, phase, paper: rgb(col), raised: rgb(mix(col, [255, 255, 255], 0.55)), sunk: rgb(mix(col, [0, 0, 0], 0.04)) };
}

let timer = 0;
export function applyDaylight() {
  const r = document.documentElement;
  const on = getState().daylight !== false && !isDark();
  const d = daylight();
  r.dataset.sun = d.phase;
  if (on) {
    r.style.setProperty("--paper", d.paper);
    r.style.setProperty("--paper-raised", d.raised);
    r.style.setProperty("--paper-sunk", d.sunk);
  } else {
    r.style.removeProperty("--paper"); r.style.removeProperty("--paper-raised"); r.style.removeProperty("--paper-sunk");
  }
  clearTimeout(timer);
  timer = window.setTimeout(applyDaylight, 5 * 60e3);
}
