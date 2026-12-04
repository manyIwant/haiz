import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { counts, measure } from "../fusion/metrics.mjs";
import { makeContext } from "../../web/src/intel/context.ts";
import { structural, changeCue, uncertainty } from "../../web/src/intel/fusion/adapters.ts";

const [frozen, teacherFile, output] = process.argv.slice(2);
if (!output) throw new Error("Usage: compare-teacher UNIFIED.gz QWEN.json OUT.gz");
const report = JSON.parse(gunzipSync(readFileSync(frozen)));
const teacher = JSON.parse(readFileSync(teacherFile));
const sha = name => createHash("sha256").update(readFileSync(new URL(name,import.meta.url))).digest("hex");
if (teacher.model!=="Qwen3-4B" || teacher.variant!=="Qwen3-4B-MLX-6bit" ||
    report.hash!==teacher.dataSha256 || sha("./teacher_schema.json")!==teacher.schemaSha256 ||
    sha("./teacher.py")!==teacher.promptScriptSha256 ||
    Object.keys(teacher.predictions).length!==report.examples.length ||
    report.examples.some(r=>!teacher.predictions[r.id])) throw new Error("Teacher run lineage or coverage mismatch");

const rows=report.examples.filter(row=>teacher.predictions[row.id].parsed);
for (const entry of report.examples) {
  const raw = teacher.predictions[entry.id];
  if (!raw.parsed) continue;
  const {row} = entry;
  const ctx=makeContext({now:row.now,events:row.events,group:row.channel});
  const frames=raw.parsed.frames;
  for (const f of frames) {
    if (f.change?.state==="review" &&
        (row.sender!=="official" || uncertainty.test(row.text) || !changeCue.test(f.span.text)
         || !row.events.some(e=>e.id===f.change.candidates[0]&&e.group===row.channel&&e.status==="active"))) {
      f.change={state:"blocked",candidates:[],reason:"原文、历史或来源未通过门禁"};
    }
  }
  const result=structural("Qwen3-4B",frames,ctx,raw.ms);
  for (const [i,f] of result.frames.entries()) {
    const owner=f.sharedTime?f.parent:i;
    const t=result.frames[owner]?.semanticTimes?.[0];
    if (t) f.time={owner,evidence:t.value.evidence,value:t.value.normalized};
  }
  entry.outputs["Qwen3-4B"]=result;
  entry.measures["Qwen3-4B"]=measure(row,result);
}
report.teacherComparison={variant:teacher.variant,valid:rows.length,total:report.examples.length,
  files:teacher.files,packages:teacher.packages,
  complete:rows.filter(r=>r.measures["Qwen3-4B"].value.complete).length,
  onValidRows:rows.length?Object.fromEntries(["R9-full","Qwen3-4B"].map(n=>[n,counts(rows,n)])):{}};
report.teachers["qwen-mlx"]=teacher.predictions;
writeFileSync(output,gzipSync(JSON.stringify(report)+"\n"));
console.log(JSON.stringify(report.teacherComparison,null,2));
