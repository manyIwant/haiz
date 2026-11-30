/**
 * HAIZ Intelligence · the light clause model (Native 004 round 3).
 *
 * A hashed character n-gram softmax over clause roles, trained in intel-lab (ml/train_light.py) and shipped
 * as int8 weights (ml-weights.json). It runs here, in plain TypeScript: offline, free, no runtime, about
 * 64 KB of weights and well under a millisecond per message. Core's rules stay in charge; the model only
 * gets a say where the rules are known to be weak (see core.ts, `mlRole`).
 */
import W from "./ml-weights";

export const ROLES = ["item", "attach", "none", "reschedule", "cancel", "retract", "amend", "exempt"] as const;
export type MlRole = (typeof ROLES)[number];

const B: number = W.buckets;
let Q: Int8Array | null = null;
function weights(): Int8Array {
  if (Q) return Q;
  const bin = atob(W.w);
  const a = new Int8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = (bin.charCodeAt(i) << 24) >> 24;
  return (Q = a);
}

function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
function grams(t: string, pre: string, ns: number[], out: string[]) {
  const s = "^" + t + "$";
  for (const n of ns) for (let i = 0; i + n <= s.length; i++) out.push(pre + s.slice(i, i + n));
}
/** must match featurize() in intel-lab/ml/train_light.py */
export function featurize(text: string, prev: string): number[] {
  const f: string[] = [];
  grams(text, "c", [1, 2, 3], f);
  if (prev) grams(prev, "p", [1, 2], f); else f.push("p<none>");
  f.push("len" + Math.min(Math.floor(text.length / 4), 6));
  return [...new Set(f.map((x) => fnv(x) % B))].sort((a, b) => a - b);
}

export const KINDS = ["homework", "exam", "deadline", "bring", "event", "notice"] as const;
export type MlKind = (typeof KINDS)[number];
/** kind / kp: the item kind and its probability, from models with a kind head (round 4 encoders) */
export type RoleGuess = { role: MlRole; p: number; probs: number[]; kind?: MlKind; kp?: number };
export function clauseRole(text: string, prev = ""): RoleGuess {
  const idx = featurize(text, prev);
  const w = weights(), K = ROLES.length, v = 1 / Math.sqrt(idx.length);
  const z = W.bias.slice();
  for (const i of idx) for (let k = 0; k < K; k++) z[k] += w[i * K + k] * W.scale[k] * v;
  const m = Math.max(...z);
  const e = z.map((x) => Math.exp(x - m));
  const s = e.reduce((a, b) => a + b, 0);
  const probs = e.map((x) => x / s);
  let best = 0;
  for (let k = 1; k < K; k++) if (probs[k] > probs[best]) best = k;
  return { role: ROLES[best], p: probs[best], probs };
}
