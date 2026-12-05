import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { counts, measure } from "../../fusion/metrics.mjs";
import {attachActionEvidence} from "../../../web/src/intel/unified/segment-action.mjs";

const [routesFile, donorFile, output, metrics] = process.argv.slice(2);
if (!metrics) throw Error("Usage: attach-action-evidence LOCKED_ROUTES.gz DONOR_PLANS.gz OUT.gz METRICS.json");
const load = file => JSON.parse(gunzipSync(readFileSync(file)));
const sha = file => createHash("sha256").update(readFileSync(file)).digest("hex");
const route = load(routesFile), donor = load(donorFile);
if (route.lineage.head !== donor.head || route.lineage.encoder !== donor.encoder ||
    route.lineage.prospective !== donor.eval.prospective.hash || route.lineage.main !== donor.eval.main.hash ||
    donor.field !== "94b6f907731e04fd874b31ac7ae6fc6e1f710ebbdf04f508d5c4f1996c3acb78") throw Error("Action evidence lineage mismatch");

const modes = ["Local-Edit", "With-Action-Object"];
function countFields(examples, variant) {
  const score = counts(examples, variant);
  return {complete: score.complete, strict: score.labelComplete, recall: score.task.recall, exactOwned: score.fields.owned,
    actionObject: score.actions, condition: score.condition, invalidEvidence: score.invalidEvidence,
    extra: score.task.fp, highRisk: examples.filter(e => e.measures[variant].value.highRisk > 0).length};
}

const sets = {};
const result = {};
for (const [name, results] of Object.entries(route.sets)) {
  const plans = donor.eval[name].rows;
  if (results.length !== plans.length) throw Error("Occurrence count differs");
  const examples = results.map((e, i) => {
    const {row} = e, p = plans[i];
    if (p.id !== row.id || p.text !== row.text) throw Error("Task candidate input mismatch");
    const source = e.outputs["Local-Edit"];
    const frames = source.frames.map((frame, owner) => attachActionEvidence(row.text, frame, owner, p.plans));
    const output = {...source, frames, name: "With-Action-Object"};
    const measures = measure(row, output);
    for (const key of ["complete", "labelComplete", "highRisk", "fp", "fn"]) {
      if (measures.value[key] !== e.measures["Local-Edit"].value[key]) {
        throw Error("Pure evidence unexpectedly altered task scoring " + row.id);
      }
    }
    return {id: e.id, group: e.group, row, outputs: {...e.outputs, "With-Action-Object": output},
      measures: {...e.measures, "With-Action-Object": measures},
      edits: frames.flatMap((f, owner) => f === source.frames[owner] ? [] : [owner])};
  });
  sets[name] = examples;
  result[name] = {edited: examples.filter(e => e.edits.length).length,
    metrics: Object.fromEntries(modes.map(mode => [mode, countFields(examples, mode)]))};
}
const lineage = {routes: sha(routesFile), donor: sha(donorFile), prospective: route.lineage.prospective, main: route.lineage.main};
writeFileSync(output, gzipSync(JSON.stringify({lineage, sets, result}) + "\n"));
writeFileSync(metrics, JSON.stringify({lineage, result}, null, 2) + "\n");
console.log(JSON.stringify(result));
