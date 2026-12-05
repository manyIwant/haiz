import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";

const [historyFile, evaluationFile, outputFile] = process.argv.slice(2);
if (!outputFile) throw Error("Usage: conflict-audit HISTORY.gz EVALUATION.gz REPORT.json");
const read = file => JSON.parse(gunzipSync(readFileSync(file)));
const history = read(historyFile), evaluation = read(evaluationFile);
if (history.encoder !== evaluation.encoder || history.lineage.selector !== evaluation.lineage.selector) {
  throw Error("Conflict scoring lineage differs");
}
function beneficial(a, b) {
  return b.tp >= a.tp && b.fp <= a.fp && b.highRisk <= a.highRisk && b.invalid <= a.invalid &&
    (b.tp > a.tp || b.fp < a.fp || b.highRisk < a.highRisk);
}
const eligible = (b, c) => c.tp >= b.tp && c.highRisk <= b.highRisk && c.invalid <= b.invalid && (!b.complete || c.complete);
function audit(rows) {
  return {messages: rows.length, edits: rows.reduce((sum, r) => sum + r.options.length, 0),
    trim: rows.reduce((sum, r) => sum + r.options.filter(o => o.survivor).length, 0),
    beneficial: rows.filter(r => r.options.some(o => beneficial(r.baseline, o.evidence))).length,
    completeFix: rows.filter(r => !r.baseline.complete && r.options.some(o => o.evidence.complete)).length,
    removeRiskWithoutLoss: rows.filter(r => r.baseline.highRisk && r.options.some(o =>
      eligible(r.baseline, o.evidence) && !o.evidence.highRisk)).length};
}
const fit = history.sets.dev.filter(r => r.split === "fit");
const dev = history.sets.dev.filter(r => r.split === "dev");
const variants = [];
for (const votes of [.25, .5, .75, 1]) {
  for (const align of [.5, .65, .8]) {
    for (const trimOnly of [false, true]) {
      const apply = row => row.options.filter(o => o.features.votes >= votes && o.features.align >= align &&
        (!trimOnly || o.survivor)).sort((a,b) => b.features.votes - a.features.votes || b.features.align - a.features.align)[0];
      const changes = rows => rows.flatMap(row => {
        const choice = apply(row);
        return choice ? [{baseline: row.baseline, choice: choice.evidence}] : [];
      });
      const score = rows => {
        const edited = changes(rows);
        return {edits: edited.length, gains: edited.filter(e => beneficial(e.baseline, e.choice)).length,
          losses: edited.filter(e => !eligible(e.baseline, e.choice)).length};
      };
      variants.push({votes, align, trimOnly, fit: score(fit), dev: score(dev)});
    }
  }
}
const supported = variants.filter(v => v.fit.gains >= 2 && v.dev.gains >= 1 && v.fit.losses === 0 && v.dev.losses === 0);
if (supported.length) throw Error("A conflict rule passed calibration; lock its parameters before evaluation.");
const lineage = Object.fromEntries([["history", historyFile], ["evaluation", evaluationFile]]
  .map(([key, file]) => [key, createHash("sha256").update(readFileSync(file)).digest("hex")]));
const report = {lineage, selected: "existing-route", fit: audit(fit), dev: audit(dev), variants,
  frozen: Object.fromEntries(Object.entries(evaluation.sets).map(([key, rows]) => [key, audit(rows)]))};
writeFileSync(outputFile, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({fit: report.fit, dev: report.dev, frozen: report.frozen}));
