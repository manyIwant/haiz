import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";

const [baseFile, freshFile, alternativeFile, controlFile, output] = process.argv.slice(2);
if (!output) throw Error("Usage: dual-segment-candidates BASE.gz FRESH_BASE.gz SECOND_HEAD.gz MATCHED_BASE.gz DUAL.gz");
const load = file => JSON.parse(gunzipSync(readFileSync(file)));
const write = (file, payload) => writeFileSync(file, gzipSync(JSON.stringify(payload) + "\n"));
const baseline = load(baseFile), fresh = load(freshFile), alternative = load(alternativeFile);
if (baseline.head !== fresh.head || baseline.head === alternative.head ||
    [fresh, alternative].some(input => input.r9 !== baseline.r9 || input.encoder !== baseline.encoder)) {
  throw Error("Candidate models must share the same encoder");
}
const baselineSuites = {...baseline.eval, prospective: fresh.eval.prospective};
const ensembles = {};
for (const [name, base] of Object.entries(baselineSuites)) {
  const other = alternative.eval[name];
  if (!other || base.hash !== other.hash || base.rows.length !== other.rows.length) {
    throw Error("Independent suite differs: " + name);
  }
  const rows = base.rows.map((row, i) => {
    const peer = other.rows[i];
    if (row.id !== peer.id || row.text !== peer.text) throw Error("Candidate notification mismatch: " + row.id);
    const plans = [row.plans, peer.plans].flatMap((group, head) =>
      group.map((plan, withinHead) => ({...plan, score: plan.score - group[0].score, head, withinHead})));
    plans.sort((a, b) => b.score - a.score || a.withinHead - b.withinHead || a.head - b.head);
    return {...row, plans};
  });
  ensembles[name] = {...base, rows};
}
const heads = [baseline.head, alternative.head];
const head = createHash("sha256").update(JSON.stringify(heads)).digest("hex");
write(controlFile, {...baseline, eval: baselineSuites});
write(output, {...baseline, head, heads, eval: ensembles});
