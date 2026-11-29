import { HANDWRITTEN } from "./handwritten.mjs";
import { generated } from "./generate.mjs";
/** every sample with its split. Hand-written: alternating dev / test in writing order. */
export function allSamples() {
  const h = HANDWRITTEN.map((s, i) => ({ now: "2026-11-27T20:00", family: 0, ...s, split: i % 2 === 0 ? "dev" : "test" }));
  return [...h, ...generated()];
}
