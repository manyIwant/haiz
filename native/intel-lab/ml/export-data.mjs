// Round 3 · writes ml/data/clauses.jsonl: one row per Core clause with its role, the clause before it,
// the message it came from and its split. Blind set 3 is never read here.
import { writeFileSync, mkdirSync } from "node:fs";
import { allSamples, blindSamples, blind2Samples } from "../samples/index.mjs";
import { generatedTrain, alignedFrom } from "../samples/train3.mjs";
import { hand3 } from "../samples/hand3.mjs";
import { clauses } from "../../web/src/intel/core.ts";

const rows = [];
const push = (rec, split) => {
  // re-split with Core's own clause splitter, so the model sees exactly what it will see in the app
  const cs = clauses(rec.text);
  let gi = 0, pos = 0;
  const bounds = rec.clauses.map((c) => { const s = rec.text.indexOf(c.text, pos); pos = s + c.text.length; return { s, e: pos, role: c.role }; });
  let lastG = -1;
  cs.forEach((c, i) => {
    while (gi < bounds.length - 1 && c.s >= bounds[gi].e) gi++;
    const g = bounds[gi];
    const role = gi === lastG ? (g.role === "item" ? "attach" : g.role) : g.role;
    lastG = gi;
    rows.push({ mid: rec.id, split, source: rec.source, i, text: c.text, prev: i ? cs[i - 1].text : "", msg: rec.text, role });
  });
};
for (const [k, r] of hand3().entries()) push(r, k % 5 === 2 ? "val-hand" : "train");
const gen = generatedTrain(2400);
gen.forEach((r, k) => push(r, k % 10 === 0 ? "val-gen" : "train"));
const old = allSamples();
for (const r of alignedFrom([...old, ...blindSamples()], clauses)) push(r, "train");
for (const r of alignedFrom(blind2Samples(), clauses)) push(r, "val");
mkdirSync("ml/data", { recursive: true });
writeFileSync("ml/data/clauses.jsonl", rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
const by = {};
for (const r of rows) { by[r.split] ??= {}; by[r.split][r.role] = (by[r.split][r.role] || 0) + 1; }
console.log(rows.length, JSON.stringify(by));
