/**
 * HAIZ Intelligence · the bundled clause model (Native 004 round 4).
 *
 * A small encoder (derived from hfl/minirbt-h256, Apache-2.0; distilled from hfl/rbt3) that reads
 * "previous clause [SEP] clause" and gives the clause a role (item / attach / none / a change) and,
 * for items, a kind. It ships inside the app under public/models/clause/ (no download), runs on the
 * phone's own ONNX Runtime (one background thread) or ONNX Runtime Web in a browser, and only ever
 * advises Core's rules (see core.ts `mlRole`). Nothing leaves the device.
 */
import { WordPiece } from "./lite/uie";
import { encodeBatch, encodeWindows } from "./clause-encode";
import { ROLES, KINDS, type RoleGuess } from "./ml";
import { openSession, type OrtSession } from "../services/ort";
import { isNative } from "../platform/native";

export type ClauseMeta = { name: string; roles: string[]; kinds: string[]; maxLen: number; bytes: number; sha256: string; t?: Record<string, number>; license?: string; base?: string; outputs?: string[]; boundaryMaxLen?: number; tBoundary?: number };
const DIR = "models/clause/";
type Loaded = { sess: OrtSession; tok: WordPiece; meta: ClauseMeta; loadMs: number; pssBeforeMB?: number; pssAfterMB?: number };
let loaded: Promise<Loaded> | null = null;
let metaP: Promise<ClauseMeta | null> | null = null;

/** the bundled model's description, or null when this build has no clause model */
export function clauseMeta(): Promise<ClauseMeta | null> {
  return (metaP ??= fetch(DIR + "clause-model.json").then((r) => (r.ok ? r.json() : null)).catch(() => null));
}

export function loadClauseModel(): Promise<Loaded> {
  return (loaded ??= (async () => {
    const meta = await clauseMeta();
    if (!meta) throw new Error("此版本未内置子句模型");
    const vocab = await (await fetch(DIR + "vocab.txt")).text();
    const t0 = performance.now();
    const sess = await openSession("clause", isNative() ? { path: "asset:" + DIR + "model.onnx" } : { url: DIR + "model.onnx" }, { threads: 1 });
    return { sess, tok: new WordPiece(vocab), meta, loadMs: performance.now() - t0, pssBeforeMB: sess.pss?.before, pssAfterMB: sess.pss?.after };
  })().catch((e) => { loaded = null; throw e; }));
}

export async function releaseClauseModel() {
  const l = loaded; loaded = null;
  if (l) await (await l).sess.release().catch(() => {});
}

const softmax = (z: Float32Array, o: number, n: number) => { let m = -Infinity; for (let i = 0; i < n; i++) m = Math.max(m, z[o + i]); const e = Array.from({ length: n }, (_, i) => Math.exp(z[o + i] - m)); const s = e.reduce((a, b) => a + b, 0); return e.map((x) => x / s); };

/** one batch: every clause of a message with the clause before it */
export type ClauseInputs = { sess: Pick<OrtSession, "run">; tok: WordPiece; meta: ClauseMeta };

export async function guessClauses(pairs: { prev: string; text: string }[]): Promise<RoleGuess[]> {
  return pairs.length ? guessClausesFrom(await loadClauseModel(), pairs) : [];
}

export async function guessClausesFrom({ sess, tok, meta }: ClauseInputs, pairs: { prev: string; text: string }[]): Promise<RoleGuess[]> {
  if (!pairs.length) return [];
  const b = encodeBatch(tok, pairs, meta.maxLen);
  const dims = [b.n, b.len];
  const out = await sess.run([{ name: "input_ids", type: "int64", dims, data: b.ids }, { name: "attention_mask", type: "int64", dims, data: b.mask }, { name: "token_type_ids", type: "int64", dims, data: b.types }]);
  const R = out.find((x) => x.name === "role_logits") ?? out[0], K = out.find((x) => x.name === "kind_logits") ?? out[1];
  return pairs.map((_, r) => {
    const probs = softmax(R.data, r * ROLES.length, ROLES.length);
    let best = 0; for (let k = 1; k < probs.length; k++) if (probs[k] > probs[best]) best = k;
    const g: RoleGuess = { role: ROLES[best], p: probs[best], probs };
    if (K) { const kp = softmax(K.data, r * KINDS.length, KINDS.length); let bk = 0; for (let k = 1; k < kp.length; k++) if (kp[k] > kp[bk]) bk = k; g.kind = KINDS[bk]; g.kp = kp[bk]; }
    return g;
  });
}

/**
 * Round 5 · the boundary head: the whole message in one pass (long ones in overlapping windows). Returns, for
 * every UTF-16 offset of `text` where a token begins, P(a new unit starts here); NaN elsewhere. A model
 * without the head (round 4) gives all NaN, which leaves Core's own clauses unchanged.
 */
export async function guessBoundary(text: string): Promise<Float32Array> {
  return guessBoundaryFrom(await loadClauseModel(), text);
}

export async function guessBoundaryFrom({ sess, tok, meta }: ClauseInputs, text: string): Promise<Float32Array> {
  const out = new Float32Array(text.length + 1).fill(NaN);
  if (!meta.outputs?.includes("boundary_logits") || !text.trim()) return out;
  const { batch: b, windows, starts } = encodeWindows(tok, text, meta.boundaryMaxLen ?? 128);
  if (!starts.length) return out;
  const dims = [b.n, b.len];
  const res = await sess.run([{ name: "input_ids", type: "int64", dims, data: b.ids }, { name: "attention_mask", type: "int64", dims, data: b.mask }, { name: "token_type_ids", type: "int64", dims, data: b.types }]);
  const B = res.find((x) => x.name === "boundary_logits");
  if (!B) return out;
  windows.forEach((w, r) => {
    for (let k = w.from; k < w.to; k++) {
      if (r > 0 && k < w.from + 16) continue; // the earlier window saw this token with more context before it
      const o = (r * b.len + (k - w.from + 1)) * 2;
      out[starts[k]] = 1 / (1 + Math.exp(B.data[o] - B.data[o + 1]));
    }
  });
  return out;
}
