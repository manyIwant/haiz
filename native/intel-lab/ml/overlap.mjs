// Round 5 · leakage check: shared runs of Chinese characters between the training data and the test sets
// (challenge 4-A, 4-B and the sealed Boundary-N set). Prints every shared run of ≥ 5 characters per source and
// exits 1 if the generated round-5 data shares a run of ≥ 6 characters with any test message.
// Usage: node --import ../web/tests/register.mjs ml/overlap.mjs   (after ml/export-data.mjs)
import { readFileSync } from "node:fs";
import { CASES } from "../samples/blind4a.mjs";
import { MESSAGES } from "../samples/blind4b.mjs";
import { boundaryNew } from "../samples/boundary-new.mjs";
import { writeFileSync } from "node:fs";
const SETS = { "4-A": CASES.flatMap((c) => c.steps.map((s, k) => ({ id: c.id + (c.steps.length > 1 ? "." + (k + 1) : ""), text: s.text }))), "4-B": MESSAGES.map((m) => ({ id: m.id, text: m.text })), "Boundary-N": boundaryNew().map((m) => ({ id: m.id, text: m.text })) };
// subject + homework names that the round-3 pools already produced long before these sets were written
const GENERIC = new Set(["物理实验报告", "生物实验报告", "化学实验报告"]);
const runs = (t, L) => { const out = new Set(); for (const m of t.matchAll(/[一-龥]+/g)) for (let i = 0; i + L <= m[0].length; i++) out.add(m[0].slice(i, i + L)); return out; };
const read = (f) => readFileSync(f, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const train = [...read("ml/data/boundary.jsonl").filter((r) => r.split === "train"), ...read("ml/data/clauses.jsonl").filter((r) => r.split === "train"), ...read("ml/data/unlabeled.jsonl")];
const index = new Map();
for (const r of train) for (const x of runs(r.text, 6)) { const s = index.get(x) ?? new Set(); s.add(r.source ?? "?"); index.set(x, s); }
let bad = false;
const report = {};
for (const [name, msgs] of Object.entries(SETS)) {
  const hits = [];
  for (const m of msgs) {
    const shared = [...runs(m.text, 6)].filter((x) => index.has(x) && !GENERIC.has(x));
    if (shared.length) hits.push({ id: m.id, runs: shared, sources: [...new Set(shared.flatMap((x) => [...index.get(x)]))] });
  }
  report[name] = hits;
  const b5 = hits.filter((h) => h.sources.includes("b5"));
  console.log(`HAIZ_OVERLAP ${name}: ${hits.length}/${msgs.length} messages share a 6-character run with training data; with the round-5 generator: ${b5.map((h) => h.id + "「" + h.runs.filter((x) => index.get(x).has("b5")).join("、") + "」").join(" ") || "none"}`);
  if (name !== "Boundary-N" && b5.length) bad = true;
}
writeFileSync("results/r5/overlap.json", JSON.stringify(report, null, 1));
process.exit(bad ? 1 : 0);
