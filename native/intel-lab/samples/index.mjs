import { HANDWRITTEN } from "./handwritten.mjs";
import { generated } from "./generate.mjs";
import { BLIND } from "./blind.mjs";
import { BLIND2 } from "./blind2.mjs";
/** every sample with its split. Hand-written: alternating dev / test in writing order. */
export function allSamples() {
  const h = HANDWRITTEN.map((s, i) => ({ now: "2026-11-27T20:00", family: 0, ...s, split: i % 2 === 0 ? "dev" : "test" }));
  return [...h, ...generated()];
}

/** the blind set: written and labelled after Core v2 was frozen, never used for tuning */
export function blindSamples() {
  return BLIND.map((s) => ({ now: "2026-11-27T20:00", family: 0, ...s, split: "blind" }));
}

/** blind set 2: sealed before round-2 rule work (results/blind2.seal.json), run once after the rules froze */
export function blind2Samples() {
  return BLIND2.map((s) => ({ now: "2026-11-27T20:00", family: 0, ...s, split: "blind" }));
}
