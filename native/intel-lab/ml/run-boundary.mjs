// Round 5 · three ways to cut a message, compared on the sealed new set (samples/boundary-new.mjs) and on the
// boundary validation messages: Core's rules, the boundary model alone, and rules + model (joint). Each route
// then runs the whole engine (role model on its clauses, Core, relation engine), so the item scores are
// end to end. Writes results/<out>.json. Thresholds come from the model's clause-model.json, never from here.
// Usage (from native/web): TZ=Asia/Shanghai node --import ./tests/register.mjs ../intel-lab/ml/run-boundary.mjs [out name]
//   HAIZ_CLAUSE_DIR=<dir> picks the model (default: the bundled one)
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { boundaryNew, NOW } from "../samples/boundary-new.mjs";
import { setOn, view, coreWithModel, relate, makeContext, clauses, clean, boundary, thresholds, meta } from "./challenge-lib.mjs";
import { setSplitMode } from "../../web/src/intel/engine.ts";
import { resplit } from "../../web/src/intel/core.ts";

const name = process.argv[2] ?? "boundary-routes";
const T = thresholds();
// rules: Core alone, no model. rules+role: Core's clauses with the role model (the exp.3 way). model / joint: re-cut by the boundary head, then the role model
const ROUTES = ["rules", "rules+role", "model", "joint"];
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2) : null; };

/** gold unit starts in the cleaned text (units located in order) */
function goldOn(ct, units) {
  let pos = 0;
  return units.map((u) => { const t = clean(u.text); const s = ct.indexOf(t, pos); if (s < 0) return null; pos = s + t.length; return { ...u, s, e: s + t.length }; });
}
async function cut(ct, route) {
  const cs = clauses(ct);
  if (route === "rules" || route === "rules+role") return cs;
  const t0 = performance.now();
  const pb = await boundary(ct);
  lat.boundary.push(performance.now() - t0);
  return resplit(ct, cs, pb, T.split ?? 0.5, T.merge ?? 0.15, route).cs;
}
const lat = { boundary: [], total: { rules: [], "rules+role": [], model: [], joint: [] } };

function segScore(starts, gold) {
  const g = new Set(gold.slice(1).map((u) => u.s)), p = new Set(starts.slice(1));
  // a predicted start within one character of a gold start counts (a separator symbol may sit between them)
  let tp = 0;
  for (const s of p) if (g.has(s) || g.has(s - 1) || g.has(s + 1)) tp++;
  return { tp, fp: p.size - tp, fn: Math.max(0, g.size - tp), exact: tp === g.size && tp === p.size };
}
function itemScore(items, gold) {
  const gi = gold.filter((u) => u.role === "item");
  const used = gi.map(() => 0);
  let extras = 0, merged = 0, kindOk = 0, kindN = 0, swallowed = 0;
  for (const it of items) {
    const [s, e] = it.spanAt;
    // an item that took in a "nothing to do", an exemption or a change unit has swallowed it (details are fine)
    swallowed += gold.filter((u) => u.role !== "item" && u.role !== "attach" && u.s < e && s < u.e).length;
    const hits = gi.map((u, k) => (u.s < e && s < u.e ? k : -1)).filter((k) => k >= 0);
    if (!hits.length) { extras++; continue; }
    if (hits.length > 1) merged += hits.length - 1;
    const k = hits.find((x) => !used[x]) ?? hits[0];
    used[k]++;
    if (gi[k].kind) { kindN++; if (gi[k].kind === it.kind) kindOk++; }
  }
  const found = used.filter((x, k) => x === 1).length - merged;
  return { units: gi.length, found: Math.max(0, found), extras, merged, swallowed, dup: used.filter((x) => x > 1).length, kindOk, kindN, ok: merged === 0 && extras === 0 && swallowed === 0 && used.every((x) => x === 1) };
}

const out = { at: new Date().toISOString(), model: { dir: process.env.HAIZ_CLAUSE_DIR ?? "bundled", sha256: meta.sha256, t: T, bytes: meta.bytes }, routes: {}, rows: [] };
const msgs = boundaryNew();
for (const route of ROUTES) {
  const S = { tp: 0, fp: 0, fn: 0, exact: 0, exactMulti: 0, multi: 0 }, I = { units: 0, found: 0, extras: 0, merged: 0, swallowed: 0, ok: 0, kindOk: 0, kindN: 0 };
  setOn(route !== "rules");
  setSplitMode(route === "rules" || route === "rules+role" ? "rules" : route);
  for (const m of msgs) {
    const ct = clean(m.text), gold = goldOn(ct, m.units);
    if (gold.some((x) => !x)) throw new Error(`${m.id}: unit not found after clean()`);
    const cs = await cut(ct, route);
    const sg = segScore(cs.map((c) => c.s), gold);
    S.tp += sg.tp; S.fp += sg.fp; S.fn += sg.fn; S.exact += sg.exact ? 1 : 0;
    if (gold.length > 1) { S.multi++; S.exactMulti += sg.exact ? 1 : 0; }
    const ctx = makeContext({ now: NOW, events: [], group: "高二（3）班" });
    const t0 = performance.now();
    const u = relate(await coreWithModel(m.text, ctx, [], 10000), ctx);
    lat.total[route].push(performance.now() - t0);
    const v = view(u);
    const items = u.items.map((it, k) => ({ ...v.items[k], spanAt: [it.span.s, it.span.e] }));
    const is = itemScore(items, gold);
    for (const k of ["units", "found", "extras", "merged", "swallowed", "kindOk", "kindN"]) I[k] += is[k];
    I.ok += is.ok ? 1 : 0;
    out.rows.push({ id: m.id, route, text: m.text, clauses: cs.map((c) => c.text), seg: sg, items: items.map((x) => `${x.kind}「${x.title}」`), changes: v.changes.map((c) => c.op), score: is });
  }
  // the same scores on the messages that share no 6-character run with any training text (ml/overlap.mjs)
  const ov = existsSync(new URL("../results/r5/overlap.json", import.meta.url)) ? new Set(JSON.parse(readFileSync(new URL("../results/r5/overlap.json", import.meta.url), "utf8"))["Boundary-N"].map((h) => h.id)) : new Set();
  const clean = out.rows.filter((r) => r.route === route && !ov.has(r.id));
  const cleanScore = { n: clean.length, fullyCorrect: `${clean.filter((r) => r.score.ok).length}/${clean.length}`, recall: `${clean.reduce((a, r) => a + r.score.found, 0)}/${clean.reduce((a, r) => a + r.score.units, 0)}`, splitExact: `${clean.filter((r) => r.seg.exact).length}/${clean.length}` };
  const P = S.tp / Math.max(1, S.tp + S.fp), R = S.tp / Math.max(1, S.tp + S.fn);
  out.routes[route] = {
    split: { P: +(100 * P).toFixed(1), R: +(100 * R).toFixed(1), F1: +(200 * P * R / Math.max(1e-9, P + R)).toFixed(1), exact: `${S.exact}/${msgs.length}`, exactMulti: `${S.exactMulti}/${S.multi}` },
    items: { recall: `${I.found}/${I.units}`, recallPct: +(100 * I.found / I.units).toFixed(1), precisionPct: +(100 * I.found / Math.max(1, I.found + I.extras + I.merged)).toFixed(1), extras: I.extras, merged: I.merged, swallowed: I.swallowed, fullyCorrect: `${I.ok}/${msgs.length}`, kind: `${I.kindOk}/${I.kindN}` },
    noOverlap: cleanScore,
    latencyMs: { p50: q(lat.total[route], 0.5), p95: q(lat.total[route], 0.95) },
  };
  console.log(route.padEnd(6), JSON.stringify(out.routes[route]));
}
out.boundaryLatencyMs = { p50: q(lat.boundary, 0.5), p95: q(lat.boundary, 0.95), n: lat.boundary.length };
out.rssMB = Math.round(process.memoryUsage().rss / 1048576);
mkdirSync(new URL("../results/r5/", import.meta.url), { recursive: true });
writeFileSync(new URL(`../results/r5/${name}.json`, import.meta.url), JSON.stringify(out, null, 1));
console.log("boundary head latency", JSON.stringify(out.boundaryLatencyMs), "rss", out.rssMB, "MB");
