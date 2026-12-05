import {readFileSync, writeFileSync} from "node:fs";
import {gunzipSync, gzipSync} from "node:zlib";
import {changed, editCandidates, selectEdit} from "../../../web/src/intel/unified/segment-routing.mjs";

const [captureFile, proposalFile, modelFile, output] = process.argv.slice(2);
if (!output) throw Error("Usage: attachment-history DEV_CAPTURE.gz PLANS.gz LOCKED_SELECTOR.json OUT.gz");
const load = file => JSON.parse(gunzipSync(readFileSync(file)));
const capture = load(captureFile);
const predictions = load(proposalFile);
const selector = JSON.parse(readFileSync(modelFile));
const development = predictions.eval.dev;
if (capture.hash !== development.hash || capture.hash !== selector.data || selector.head !== predictions.head ||
    selector.encoder !== predictions.encoder || development.rows.length !== capture.examples.length) {
  throw Error("Historical proposal lineage differs");
}
const rows = capture.examples.map(({row, outputs}, i) => {
  const {id, text, plans} = development.rows[i];
  if (row.id !== id || row.text !== text) throw Error("Historical notification differs: " + row.id);
  const base = outputs.Expanded;
  const edits = editCandidates(row, base, outputs.Claude, plans);
  const {selected} = selectEdit(edits, selector);
  const stable = selected < 0 ? base : changed(base, edits[selected]);
  return {id, text, frames: row.split === "fit" ? [stable.frames, ...plans.map(plan => plan.frames)] : [stable.frames]};
});
writeFileSync(output, gzipSync(JSON.stringify({data: capture.hash, encoder: predictions.encoder, rows}) + "\n"));
