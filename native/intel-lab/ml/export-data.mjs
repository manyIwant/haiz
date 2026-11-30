// Round 3/4 · writes ml/data/clauses.jsonl: one row per Core clause with its role, the clause before it,
// the message it came from and its split, plus the item kind
// on item rows (gold kind for generated, hand4 and aligned rows; Core's rule kind for hand3). Blind set 3 is never read here.
import { writeFileSync, mkdirSync } from "node:fs";
import { allSamples, blindSamples, blind2Samples } from "../samples/index.mjs";
import { generatedTrain, alignedFrom } from "../samples/train3.mjs";
import { hand3 } from "../samples/hand3.mjs";
import { hand4 } from "../samples/hand4.mjs";
import { clauses, kindOf } from "../../web/src/intel/core.ts";
import { boundaryGenerated, boundaryHand } from "../samples/boundary5.mjs";
const HAS_TIME = /(今天|明天|后天|今晚|明早|周[一二三四五六日天]|星期|下周|本周|这周|[0-9一二三四五六七八九十]+[点:：]|上午|下午|晚上|中午|早上|月\d|\d+[月号日])/;

const rows = [];
const push = (rec, split) => {
  // re-split with Core's own clause splitter, so the model sees exactly what it will see in the app
  const cs = clauses(rec.text);
  let gi = 0, pos = 0;
  const bounds = rec.clauses.map((c) => { const s = rec.text.indexOf(c.text, pos); pos = s + c.text.length; return { s, e: pos, role: c.role, kind: c.kind }; });
  let lastG = -1;
  cs.forEach((c, i) => {
    while (gi < bounds.length - 1 && c.s >= bounds[gi].e) gi++;
    const g = bounds[gi];
    const role = gi === lastG ? (g.role === "item" ? "attach" : g.role) : g.role;
    const first = gi !== lastG;
    lastG = gi;
    const kind = role === "item" && first ? (g.kind ?? kindOf(rec.text.slice(g.s, g.e), HAS_TIME.test(rec.text))) : null;
    rows.push({ mid: rec.id, split, source: rec.source, i, text: c.text, prev: i ? cs[i - 1].text : "", msg: rec.text, role, kind, kindSrc: kind ? (g.kind ? "gold" : "rules") : null });
  });
};
for (const [k, r] of hand3().entries()) push(r, k % 5 === 2 ? "val-hand" : "train");
for (const [k, r] of hand4().entries()) push(r, k % 4 === 1 ? "val-hand4" : "train");
const gen = generatedTrain(2400);
gen.forEach((r, k) => push(r, k % 10 === 0 ? "val-gen" : "train"));
const old = allSamples();
for (const r of alignedFrom([...old, ...blindSamples()], clauses)) push(r, "train");
for (const r of alignedFrom(blind2Samples(), clauses)) push(r, "val");
// round 4 · unlabelled pairs for distillation (the teacher labels them): fresh generated messages from
// another seed, and real clauses paired with a different real clause before them
const real = rows.filter((r) => r.split === "train" && r.source !== "generated");
let rs = 7;
const rr = () => { rs = (rs * 1103515245 + 12345) % 2147483648; return rs / 2147483648; };
const unl = [];
for (const r of generatedTrain(3000, 777)) { const cs = clauses(r.text); cs.forEach((c, i) => unl.push({ mid: r.id, split: "unlab", source: "generated-u", text: c.text, prev: i ? cs[i - 1].text : "" })); }
for (let k = 0; k < 3000; k++) { const a = real[Math.floor(rr() * real.length)], b = real[Math.floor(rr() * real.length)]; unl.push({ mid: `mix${k}`, split: "unlab", source: "real-mix", text: a.text, prev: rr() < 0.3 ? "" : b.text }); }
mkdirSync("ml/data", { recursive: true });
// round 5 · Semantic Boundary: whole messages with the character offsets where each unit starts, in many
// writing styles; and the units of generated messages as role rows (the clauses a re-split produces)
const ALL = ["orig", "none", "space", "newline", "slash", "symbol", "mixed"];
const bTrain = boundaryGenerated(9000, 5), bVal = boundaryGenerated(1000, 9191);
const brows = [
  ...bTrain.map((r) => ({ split: "train", ...r })),
  ...boundaryHand("hand3", (k) => k % 5 !== 2, ["orig", "none", "space", "newline", "mixed"], 31).map((r) => ({ split: "train", ...r })),
  ...boundaryHand("hand4", (k) => k % 4 !== 1, ["orig", "none", "space", "newline", "mixed"], 41).map((r) => ({ split: "train", ...r })),
  ...bVal.map((r) => ({ split: "val-b", ...r })),
  ...boundaryHand("hand3", (k) => k % 5 === 2, ALL, 32).map((r) => ({ split: "val-bhand", ...r })),
  ...boundaryHand("hand4", (k) => k % 4 === 1, ALL, 42).map((r) => ({ split: "val-bhand", ...r })),
];
writeFileSync("ml/data/boundary.jsonl", brows.map(({ split, id, source, style, text, starts }) => JSON.stringify({ split, id, source, style, text, starts, startsCp: starts.map((x) => Array.from(text.slice(0, x)).length) })).join("\n") + "\n");
const bs = {}; for (const r of brows) bs[r.split] = (bs[r.split] || 0) + 1;
console.log("boundary", JSON.stringify(bs));
const unitRows = (r, split) => r.units.forEach((u, i) => {
  const text = r.text.slice(u.s, u.e).replace(/\s+/g, " ").trim(), prev = i ? r.text.slice(r.units[i - 1].s, r.units[i - 1].e).replace(/\s+/g, " ").trim() : "";
  rows.push({ mid: r.id, split, source: "b5", i, text, prev, msg: r.text, role: u.role, kind: u.role === "item" ? u.kind ?? null : null, kindSrc: u.role === "item" && u.kind ? "gold" : null });
});
bTrain.slice(0, 2500).forEach((r) => unitRows(r, "train"));
bVal.slice(0, 500).forEach((r) => unitRows(r, "val-b5"));
writeFileSync("ml/data/unlabeled.jsonl", unl.map((r) => JSON.stringify(r)).join("\n") + "\n");
console.log("unlabelled", unl.length);
writeFileSync("ml/data/clauses.jsonl", rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
const by = {};
for (const r of rows) { by[r.split] ??= {}; by[r.split][r.role] = (by[r.split][r.role] || 0) + 1; }
console.log(rows.length, JSON.stringify(by));
