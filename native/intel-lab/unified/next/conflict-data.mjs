import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import {gunzipSync, gzipSync} from "node:zlib";
import {measure} from "../../fusion/metrics.mjs";
import {changed, editCandidates, selectEdit} from "../../../web/src/intel/unified/segment-routing.mjs";
import {conflictOptions} from "./conflict-options.mjs";

const [mode, routeFile, candidateFile, selectorFile, outputFile] = process.argv.slice(2);
if (!outputFile || !["history", "evaluation"].includes(mode)) throw Error("Usage: conflict-data MODE CAPTURE.gz CANDIDATES.gz SELECTOR.json OUTPUT.gz");
const read = filename => JSON.parse(gunzipSync(readFileSync(filename)));
const fixture = read(routeFile), candidate = read(candidateFile);
const selector = JSON.parse(readFileSync(selectorFile));
const history = mode === "history";
if (candidate.encoder !== selector.encoder || candidate.r9 !== selector.meta.r9 ||
    (history && (fixture.hash !== candidate.eval.dev.hash || fixture.hash !== selector.data))) {
  throw Error("Conflict candidate lineage differs");
}
const compact = ({value}) => ({tp: value.tp, fp: value.fp, highRisk: value.highRisk, complete: value.complete,
  strict: value.labelComplete, invalid: value.invalidEvidence});
const source = history ? {dev: fixture.examples} : fixture.sets;
const sets = {};
for (const [suite, entries] of Object.entries(source)) {
  const predictions = candidate.eval[suite].rows;
  if (predictions.length !== entries.length) throw Error("Missing conflict candidates: " + suite);
  sets[suite] = entries.map(({row, outputs, needsReview}, i) => {
    const {id, text, plans} = predictions[i];
    if (id !== row.id || text !== row.text) throw Error("Conflict candidate row differs: " + row.id);
    let base = outputs["Local-Edit"];
    let review = needsReview?.["Local-Edit"];
    if (history) {
      const edits = editCandidates(row, outputs.Expanded, outputs.Claude, plans);
      const {selected} = selectEdit(edits, selector);
      base = selected < 0 ? outputs.Expanded : changed(outputs.Expanded, edits[selected]);
      review = Boolean(needsReview || selected >= 0);
    }
    const baseline = compact(measure(row, base));
    const options = conflictOptions(row, base, plans).map(({output, ...option}) => ({...option,
      features: {...option.features, votes: option.votes / plans.length},
      evidence: compact(measure(row, output)), output}));
    return {id, text, group: row.group, split: row.split, review, baseline, options,
      ...(history ? {} : {row, base, Claude: outputs.Claude})};
  });
}
const lineage = Object.fromEntries([["routes", routeFile], ["candidate", candidateFile], ["selector", selectorFile]]
  .map(([key, file]) => [key, createHash("sha256").update(readFileSync(file)).digest("hex")]));
writeFileSync(outputFile, gzipSync(JSON.stringify({encoder: candidate.encoder, lineage, sets}) + "\n"));
