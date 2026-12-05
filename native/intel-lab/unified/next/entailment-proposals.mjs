import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import {gunzipSync, gzipSync} from "node:zlib";
import {measure} from "../../fusion/metrics.mjs";
import {valid} from "../../../web/src/intel/fusion/types.ts";

const [mode, sourceFile, framesFile, outputFile] = process.argv.slice(2);
if (!outputFile || !["history","replay"].includes(mode)) throw Error("Usage: entailment-proposals MODE CAPTURE.gz HISTORICAL_FRAMES.gz OUT.gz");
const read = file => JSON.parse(gunzipSync(readFileSync(file)));
const source = read(sourceFile), frames = mode === "history" ? read(framesFile) : null;
if (frames && frames.data !== source.hash) throw Error("Entailment history lineage differs");
const tags = new Set(["time","condition","audience"]);
const quotes = /[「『“‘《"]/u;
const suffix = /[。；;，,！？!?\s]+$/u;
const compact = ({value}) => ({tp:value.tp, fp:value.fp, highRisk:value.highRisk, invalid:value.invalidEvidence,
  complete:value.complete, strict:value.labelComplete});

function examples(row, base) {
  return base.frames.flatMap((frame,index) => {
    if (frame.role !== "task" || frame.parent != null || frame.change || frame.time || frame.sharedTime ||
        frame.semanticTimes?.length || frame.fields.some(f => tags.has(f.type)) || quotes.test(frame.span.text) ||
        !valid(row.text, frame.span) || base.frames.some((f,i) => i !== index &&
          (f.parent === index || f.time?.owner === index || f.action?.owner === index ||
            f.semanticTimes?.some(t => t.owner === index)))) return [];
    const sorted = type => frame.fields.filter(f => f.type === type && valid(row.text, f) &&
      f.s >= frame.span.s && f.e <= frame.span.e);
    const actions = sorted("action"), objects = sorted("object");
    const claim = actions.length === 1 && objects.length === 1 ? actions[0].text + objects[0].text :
      frame.span.text.replace(suffix,"");
    if (claim.length < 3 || claim.length > 96) return [];
    const {action, ...kept} = frame;
    const alternative = {...base, frames:base.frames.map((f,i) => i === index ?
      {...kept, role:"uncertain", reviewReason:"待办语义需要核对"} : f)};
    return [{index, claim, after:compact(measure(row,alternative)), result:alternative}];
  });
}

const groups = frames ? {dev:source.examples} : source.sets;
const suites = {};
for (const [name, entries] of Object.entries(groups)) {
  suites[name] = entries.map((entry,i) => {
    const {row, outputs, needsReview} = entry;
    const prior = frames?.rows[i];
    if (prior && (prior.id !== row.id || prior.text !== row.text)) throw Error("Entailment candidate row differs");
    const base = prior ? {...outputs.Expanded, frames:prior.frames[0], starts:prior.frames[0].slice(1).map(f => f.span.s)} :
      outputs["Local-Edit"];
    return {id:row.id, split:row.split, sender:row.sender, premise:row.text, review:!!(prior ? needsReview : needsReview["Local-Edit"]),
      baseline:compact(measure(row,base)), examples:examples(row,base), ...(prior ? {} : {base, row})};
  });
}
const lineage = [sourceFile, ...(frames ? [framesFile] : [])].map(f => createHash("sha256").update(readFileSync(f)).digest("hex"));
writeFileSync(outputFile,gzipSync(JSON.stringify({lineage,suites})+"\n"));
