import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import {gunzipSync, gzipSync} from "node:zlib";
import {changed, editCandidates, selectEdit} from "../../../web/src/intel/unified/segment-routing.mjs";
import {measure} from "../../fusion/metrics.mjs";

const [mode, baseFile, candidatesFile, modelFile, output] = process.argv.slice(2);
if (!output || !["history","augmentation","evaluation"].includes(mode)) throw Error("Usage: dense-edit-data MODE CAPTURE.gz CANDIDATES.gz LOCKED_SELECTOR.json OUT.gz");
const read = file => JSON.parse(gunzipSync(readFileSync(file)));
const sha = file => createHash("sha256").update(readFileSync(file)).digest("hex");
const capture = read(baseFile), candidate = read(candidatesFile), stable = JSON.parse(readFileSync(modelFile));
const historical = mode !== "evaluation";
const group = historical ? {dev:capture.examples} : capture.sets;
if (candidate.encoder !== stable.encoder || candidate.head !== stable.head ||
    candidate.r9 !== stable.meta.r9 || (historical && candidate.eval.dev.hash !== capture.hash) ||
    (mode === "history" && capture.hash !== stable.data) ||
    (mode === "augmentation" && capture.examples.some(({row}) => row.split !== "fit" || !row.id.startsWith("aug-")))) {
  throw Error("Dense edit training lineage differs");
}
const compact = ({value}) => ({complete:value.complete, strict:value.labelComplete, highRisk:value.highRisk,
  tp:value.tp, fp:value.fp, invalid:value.invalidEvidence});
const identity = frame => [frame.role,frame.span.s,frame.span.e,frame.parent];
const shape = frames => JSON.stringify(frames.map(identity));
const added = (before, after) => after.filter(f => !before.some(g => JSON.stringify(identity(g)) === JSON.stringify(identity(f))));
const suites = {};
for (const [name, entries] of Object.entries(group)) {
  const planRows = candidate.eval[name].rows;
  if (planRows.length !== entries.length) throw Error("Dense edit suite length differs " + name);
  suites[name] = entries.map(({row,outputs,needsReview}, i) => {
    const p = planRows[i];
    if (p.id !== row.id || p.text !== row.text) throw Error("Dense edit row differs: " + row.id);
    const source = historical ? outputs.Expanded : outputs.Baseline;
    const edits = editCandidates(row, source, outputs.Claude, p.plans);
    const chosen = historical ? selectEdit(edits,stable).selected : -1;
    const current = historical ? (chosen < 0 ? source : changed(source,edits[chosen])) : outputs["Local-Edit"];
    const present = new Set([shape(current.frames)]);
    const options = edits.flatMap(edit => {
      if (!edit.allowed) return [];
      const result = changed(source,edit);
      const key = shape(result.frames);
      if (present.has(key)) return [];
      present.add(key);
      return [{type:edit.type, features:edit.features, before:added(result.frames,current.frames),
        after:added(current.frames,result.frames), result, scores:compact(measure(row,result))}];
    });
    return {id:row.id, text:row.text, split:row.split, group:row.group, sender:row.sender, base:current,
      review:historical ? Boolean(needsReview || chosen >= 0) : Boolean(needsReview["Local-Edit"]),
      baseline:compact(measure(row,current)), edits:options};
  });
}
writeFileSync(output,gzipSync(JSON.stringify({lineage:{source:sha(baseFile),candidates:sha(candidatesFile),
  locked:sha(modelFile),encoder:candidate.encoder}, suites})+"\n"));
