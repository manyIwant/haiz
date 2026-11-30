// Shared by the Blind 4 runners · run every message through Core alone and Core + the shipped clause model (the app's own path:
// engine.coreWithModel with the bundled ONNX file, run here by onnxruntime-web), then the relation engine.
// Writes results/blind4b/run.json with, per message: Core's clauses, the model's guess for each, both final
// readings, and the unit-level score. Nothing here is tuned: thresholds come from clause-model.json.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { understandCore, clauses, clean } from "../../web/src/intel/core.ts";
import { coreWithModel, setClauseGuesser } from "../../web/src/intel/engine.ts";
import { relate } from "../../web/src/intel/relation.ts";
import { makeContext } from "../../web/src/intel/context.ts";
import { WordPiece } from "../../web/src/intel/lite/uie.ts";
import { encodeBatch, encodeWindows } from "../../web/src/intel/clause-encode.ts";
import { ROLES, KINDS } from "../../web/src/intel/ml.ts";

// HAIZ_CLAUSE_DIR picks another model directory (round 5 candidates); the default is the bundled exp.3 model
const D = process.env.HAIZ_CLAUSE_DIR ? process.env.HAIZ_CLAUSE_DIR.replace(/\/?$/, "/") : new URL("../../web/public/models/clause/", import.meta.url).pathname;
const meta = JSON.parse(readFileSync(D + "clause-model.json", "utf8"));
const req = createRequire(new URL("../../web/package.json", import.meta.url));
const ort = await import(req.resolve("onnxruntime-web"));
ort.env.wasm.numThreads = 1;
const sess = await ort.InferenceSession.create(readFileSync(D + "model.onnx"));
const tok = new WordPiece(readFileSync(D + "vocab.txt", "utf8"));
const sm = (a) => { const m = Math.max(...a), e = a.map((x) => Math.exp(x - m)), s = e.reduce((p, q) => p + q, 0); return e.map((x) => x / s); };
export async function guess(pairs) {
  const b = encodeBatch(tok, pairs, meta.maxLen), T = (d) => new ort.Tensor("int64", d, [b.n, b.len]);
  const o = await sess.run({ input_ids: T(b.ids), attention_mask: T(b.mask), token_type_ids: T(b.types) });
  return pairs.map((_, r) => {
    const p = sm(Array.from(o.role_logits.data.slice(r * 8, r * 8 + 8))), k = sm(Array.from(o.kind_logits.data.slice(r * 6, r * 6 + 6)));
    const bi = p.indexOf(Math.max(...p)), bk = k.indexOf(Math.max(...k));
    return { role: ROLES[bi], p: p[bi], probs: p, kind: KINDS[bk], kp: k[bk] };
  });
}
/** round 5 · the boundary head, exactly as clause.ts guessBoundary reads it */
export async function boundary(text) {
  const out = new Float32Array(text.length + 1).fill(NaN);
  if (!meta.outputs?.includes("boundary_logits") || !text.trim()) return out;
  const { batch: b, windows, starts } = encodeWindows(tok, text, meta.boundaryMaxLen ?? 128);
  if (!starts.length) return out;
  const T = (d) => new ort.Tensor("int64", d, [b.n, b.len]);
  const o = await sess.run({ input_ids: T(b.ids), attention_mask: T(b.mask), token_type_ids: T(b.types) });
  const B = o.boundary_logits.data;
  windows.forEach((w, r) => { for (let k = w.from; k < w.to; k++) { if (r > 0 && k < w.from + 16) continue; const q = (r * b.len + (k - w.from + 1)) * 2; out[starts[k]] = 1 / (1 + Math.exp(B[q] - B[q + 1])); } });
  return out;
}
export let on = false;
export const setOn = (v) => { on = v; };
export const thresholds = () => ({ ...meta.t, ...(meta.tBoundary ? { split: meta.tBoundary } : {}) });
setClauseGuesser({ id: "clause", enabled: () => on, guess, thresholds, ...(meta.outputs?.includes("boundary_logits") ? { boundary } : {}) });

const day = (s) => (s ? s.slice(0, 10) : null), hm = (s) => (s && s.length > 10 ? s.slice(11, 16) : null);
export const view = (u) => ({
  irrelevant: u.irrelevant, why: u.irrelevantWhy ?? null,
  items: u.items.map((i) => ({ id: i.id, dup: i.duplicateOf?.eventId ?? null, steps: (i.steps ?? []).map((s) => s.text), kind: i.kind, title: i.title, start: i.when?.value?.start ?? null, deadline: !!i.when?.value?.deadline, label: i.when?.value?.label ?? null,
    place: i.place?.value ?? null, audience: i.audience?.value ?? null, materials: i.materials.map((m) => m.value), requirements: i.requirements.map((m) => m.value), exceptions: i.exceptions.map((m) => m.value), span: i.span?.text })),
  changes: u.changes.map((c) => ({ op: c.op, target: c.target?.text ?? c.target?.keywords?.join("") ?? null, match: c.match?.eventId ?? null, alternatives: (c.alternatives ?? []).map((a) => a.eventId), newStart: c.newWhen?.value?.start ?? null, amend: c.amend?.value ?? null, audience: c.audience?.value ?? null, span: c.span?.text })),
});
export function score(g, v) {
  const units = g.gold.units, hit = units.map(() => []), extras = [], merged = [];
  for (const it of v.items) {
    const hay = [it.title, ...it.materials].join(" ").toLowerCase();
    const ms = units.map((u, k) => (u.any.some((w) => hay.includes(w.toLowerCase())) ? k : -1)).filter((k) => k >= 0);
    // an item that matches several units: it counts for the first one still open, and the others are merged into it
    const open = ms.filter((k) => hit[k].length < (units[k].max ?? 1));
    if (!open.length) { extras.push(it.title); continue; }
    hit[open[0]].push(it);
    if (ms.length > 1) merged.push({ item: it.title, units: ms.map((k) => units[k].name) });
  }
  const fieldErr = [];
  const unitRes = units.map((u, k) => {
    const its = hit[k];
    if (!its.length) return { unit: u.name, hit: false };
    const it = its[0];
    const r = { unit: u.name, hit: true, kindOk: u.kinds.includes(it.kind) && its.every((x) => u.kinds.includes(x.kind)) };
    if (u.date !== undefined) r.dateOk = u.date === null ? true : its.every((x) => day(x.start) === u.date);
    if (u.time) r.timeOk = hm(it.start) === u.time;
    if (u.deadline) r.deadlineOk = it.deadline;
    if (u.place) r.placeOk = !!it.place && it.place.includes(u.place);
    if (u.audience) r.audienceOk = !!it.audience && it.audience.includes(u.audience);
    if (u.all) r.allOk = u.all.every((w) => its.some((x) => [x.title, ...x.materials].join(" ").includes(w)));
    for (const f of ["kindOk", "dateOk", "timeOk", "deadlineOk", "placeOk", "audienceOk", "allOk"]) if (r[f] === false) fieldErr.push(`${u.name}: ${f.replace("Ok", "")}`);
    return r;
  });
  // merged units are not hits for the units absorbed into another item
  for (const m of merged) for (const name of m.units.slice(1)) { const r = unitRes.find((x) => x.unit === name); if (r && r.hit && hit[units.findIndex((u) => u.name === name)][0]?.title === m.item) r.hit = false; }
  let changeOk = null, exemptOk = null, irrOk = null;
  if (g.gold.changes) changeOk = g.gold.changes.every(([op, id]) => v.changes.some((c) => c.op === op && c.match === id));
  if (g.gold.exemption) exemptOk = v.changes.some((c) => c.op === "exempt") || v.items.some((i) => i.exceptions.length || /没交|未交|其余|剩下|尚未/.test(i.audience ?? ""));
  if (g.gold.irrelevant) irrOk = v.items.length === 0 && v.changes.length === 0;
  const tp = unitRes.filter((r) => r.hit).length;
  const ok = tp === units.length && !extras.length && !merged.length && unitRes.every((r) => r.kindOk !== false && r.dateOk !== false && r.timeOk !== false && r.deadlineOk !== false && r.allOk !== false)
    && changeOk !== false && exemptOk !== false && irrOk !== false;
  return { ok, tp, units: units.length, extras, merged, unitRes, fieldErr, changeOk, exemptOk, irrOk };
}
export { understandCore, clauses, clean, coreWithModel, relate, makeContext, meta };
