// Round 3 · choose ML_T for Core + a clause model (light by default, or --enc-replay <predictions.json>) on the spent sets (dev, test, blind 1, blind 2). Never blind 3.
import { allSamples, blindSamples, blind2Samples } from "../samples/index.mjs";
import { score, summarize } from "../bench/metrics.mjs";
import { understandCore, setClauseModel } from "../../web/src/intel/core.ts";
import { clauseRole as light } from "../../web/src/intel/ml.ts";
import { readFileSync } from "node:fs";
const ai = process.argv.indexOf("--enc-replay");
let clauseRole = light;
if (ai > 0) { const P = JSON.parse(readFileSync(process.argv[ai + 1], "utf8")); clauseRole = (t, p) => { const v = P[`${p}\u0001${t}`]; return v ? { role: v[0], p: v[1], probs: v[2], kind: v[3], kp: v[4] } : { role: "item", p: 0, probs: [] }; }; }
import { relate } from "../../web/src/intel/relation.ts";
import { makeContext } from "../../web/src/intel/context.ts";
const sets = { devtest: allSamples(), blind1: blindSamples(), blind2: blind2Samples() };
const run = (S) => summarize(S.map((s) => { const c = makeContext({ now: s.now, events: s.events ?? [], group: "高二（3）班" }); return score(s, relate(understandCore(s.text, c), c)); }));
const fmt = (m) => `P ${m.itemPrecision} R ${m.itemRecall} irr ${m.irrelevantF1} chOp ${m.changeOpAccuracy} link ${m.changeLinkAccuracy}`;
setClauseModel(null);
const base = Object.fromEntries(Object.entries(sets).map(([k, S]) => [k, run(S)]));
console.log("rules only   ", Object.entries(base).map(([k, m]) => `${k}: ${fmt(m)}`).join(" | "));
const grid = [];
for (const none of [0.6, 0.7, 0.8, 0.9, 1.1]) for (const item of [0.6, 0.7, 0.8, 0.9, 1.1]) for (const op of [0.6, 0.75, 0.9, 1.1]) for (const attach of [0.7, 0.85, 1.1]) {
  setClauseModel(clauseRole, { none, item, op, attach });
  const r = Object.fromEntries(Object.entries(sets).map(([k, S]) => [k, run(S)]));
  const obj = ["devtest", "blind1", "blind2"].reduce((a, k) => a + r[k].itemPrecision + r[k].itemRecall + r[k].irrelevantF1 + (r[k].changeOpAccuracy ?? 0) - (base[k].itemPrecision + base[k].itemRecall + base[k].irrelevantF1 + (base[k].changeOpAccuracy ?? 0)), 0);
  grid.push({ t: { none, item, op, attach }, obj: +obj.toFixed(1), r });
}
grid.sort((a, b) => b.obj - a.obj);
for (const g of grid.slice(0, 5)) console.log("HAIZ_TUNE", JSON.stringify(g.t), "gain", g.obj, "|", Object.entries(g.r).map(([k, m]) => `${k}: ${fmt(m)}`).join(" | "));
// round 4: with the best role thresholds fixed, choose the kind threshold (models with a kind head only)
const best = grid[0].t, kobj = (r) => ["devtest", "blind1", "blind2"].reduce((a, k) => a + r[k].itemPrecision + r[k].itemRecall + r[k].irrelevantF1 + (r[k].changeOpAccuracy ?? 0) + (r[k].kindAccuracy ?? 0), 0);
const kg = [];
for (const kind of [0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1.1]) {
  setClauseModel(clauseRole, { ...best, kind });
  const r = Object.fromEntries(Object.entries(sets).map(([k, S]) => [k, run(S)]));
  kg.push({ t: { ...best, kind }, obj: +kobj(r).toFixed(1), kinds: Object.entries(r).map(([k, m]) => `${k}: kind ${m.kindAccuracy}`).join(" | ") });
}
kg.sort((a, b) => b.obj - a.obj);
for (const g of kg.slice(0, 3)) console.log("HAIZ_TUNE_KIND", JSON.stringify(g.t), "score", g.obj, "|", g.kinds);
setClauseModel(null);
