import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const [routesFile, output] = process.argv.slice(2);
if (!output) throw Error("Usage: audit-segment-edits ROUTES.gz OUT.json");
const bytes = readFileSync(routesFile);
const {sets} = JSON.parse(gunzipSync(bytes));
const reports = {};
for (const [name, examples] of Object.entries(sets)) {
  const correct = examples.filter(e => e.measures.Baseline.value.complete);
  const failed = examples.filter(e => !e.measures.Baseline.value.complete);
  const risky = examples.filter(e => e.measures.Baseline.value.highRisk > 0);
  const recovered = row => row.measures["Local-Edit"].value.complete;
  const safeQuality = row => row.edits.filter(edit => edit.allowed && edit.measures.invalidEvidence === 0);
  reports[name] = {
    messages: examples.length,
    originalComplete: correct.length,
    originalIncomplete: failed.length,
    completePlanExists: failed.filter(e => e.edits.some(c => c.measures.complete)).length,
    completeAllowedPlanExists: failed.filter(e => safeQuality(e).some(c => c.measures.complete)).length,
    completeAllowedPlanSelected: failed.filter(recovered).length,
    originalRisk: risky.length,
    safePlanExists: risky.filter(e => e.edits.some(c => c.measures.highRisk === 0)).length,
    safeAllowedPlanWithRecallExists: risky.filter(e => safeQuality(e).some(c =>
      c.measures.highRisk === 0 && c.measures.tp >= e.measures.Baseline.value.tp)).length,
    safePlanSelected: risky.filter(e => e.measures["Local-Edit"].value.highRisk === 0).length,
  };
}
const lineage = createHash("sha256").update(bytes).digest("hex");
writeFileSync(output, JSON.stringify({lineage, reports}, null, 2) + "\n");
