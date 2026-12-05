import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const [old, current, output] = process.argv.slice(2);
if (!output) throw Error("Usage: compare-compositional CONTROL_RESULTS.gz AUGMENTED_RESULTS.gz OUT.json");
const load = path => JSON.parse(gunzipSync(readFileSync(path)));
const control = load(old), augmented = load(current);
const result = {};
for (const [name, base] of Object.entries(control.sets)) {
  const alternative = augmented.sets[name];
  if (base.length !== alternative.length || base.some((row, i) => row.id !== alternative[i].id || row.row.text !== alternative[i].row.text)) {
    throw Error("The two studies used different fixtures: " + name);
  }
  const can = (row, metric) => row.planMeasures.some(p => p.value[metric]);
  const oracle = metric => base.filter((row, i) => row.measures.Baseline.value[metric] ||
    can(row, metric) || can(alternative[i], metric)).length;
  result[name] = {messages: base.length, control: control.summary[name], augmented: augmented.summary[name],
    union: {complete: oracle("complete"), strict: oracle("labelComplete")}};
}
writeFileSync(output, JSON.stringify({control: control.lineage, augmented: augmented.lineage, result}, null, 2) + "\n");
