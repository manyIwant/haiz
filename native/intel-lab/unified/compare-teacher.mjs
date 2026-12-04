import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { counts, measure } from "../fusion/metrics.mjs";
import { makeContext } from "../../web/src/intel/context.ts";
import { structural, changeCue, uncertainty } from "../../web/src/intel/fusion/adapters.ts";
import { valid } from "../../web/src/intel/fusion/types.ts";

const [frozen, output, ...teacherFiles] = process.argv.slice(2);
if (!teacherFiles.length) throw new Error("Usage: compare-teacher UNIFIED.gz OUT.gz TEACHER.json ...");
const report = JSON.parse(gunzipSync(readFileSync(frozen)));
const specs=JSON.parse(readFileSync(new URL("./product/weights.json",import.meta.url)));
const sha = name => createHash("sha256").update(readFileSync(new URL(name,import.meta.url))).digest("hex");
const roles = new Set(["task","requirement","shared_object","negation","conditional_exemption","completed_exemption","uncertain","defer","cancel","reschedule"]);
report.teacherComparisons = {};
report.teachers ??= {};
for (const file of teacherFiles) {
  const teacher=JSON.parse(readFileSync(file));
  if (teacher.triageSha256||teacher.choicesSha256||teacher.conditionsSha256) {
    throw new Error("Partial teacher outputs require their task-specific scorer");
  }
  const spec=specs[teacher.variant];
  const compact=Boolean(teacher.compactSha256);
  const name=(spec ? teacher.variant : "Qwen3-4B")+(compact?"-compact":"");
  if (compact&&sha("./next/compact.py")!==teacher.compactSha256) throw new Error("Compact schema lineage mismatch");
  if (!["Qwen3-4B","Qwen3-8B","Granite-4.0-H-Micro"].includes(teacher.model) ||
      (!spec&&teacher.variant!=="Qwen3-4B-MLX-6bit") ||
      (spec&&(teacher.files[spec.file]!==spec.sha256||teacher.weightBytes!==spec.bytes)) ||
      report.hash!==teacher.dataSha256 || sha("./teacher_schema.json")!==teacher.schemaSha256 ||
      sha("./teacher.py")!==teacher.promptScriptSha256 ||
      report.teacherComparisons[name]) throw new Error("Teacher run lineage mismatch");
  const rows=report.examples.filter(row=>teacher.predictions[row.id]);
  if (!rows.length||rows.length!==Object.keys(teacher.predictions).length) throw new Error("Teacher row coverage mismatch");
  const selected=rows.map(r=>r.id);
  if (teacher.ids && (new Set(teacher.ids).size!==teacher.ids.length || selected.some(id=>!teacher.ids.includes(id)))) {
    throw new Error("Teacher responses do not match the selected frozen rows");
  }
  let syntax=0, evidenceCorrect=0, quotes=0, recognized=0;
  const validRows=[];
  for (const entry of rows) {
    const raw=teacher.predictions[entry.id];
    const {row}=entry;
    try {
      const parsed=JSON.parse(raw.raw);
      syntax++;
      const allQuotes=compact?(Array.isArray(parsed?.items)?parsed.items:[]).filter(f=>f).flatMap(f=>
        Object.entries(f).filter(([k])=>!["role","owner","timeFrom","targetId"].includes(k)).map(([,v])=>v))
        :(Array.isArray(parsed?.frames)?parsed.frames:[]).filter(f=>f).flatMap(f=>
          [f.quote,...(Array.isArray(f.fields)?f.fields.map(d=>d?.quote):[])]);
      quotes+=allQuotes.length;
      evidenceCorrect+=allQuotes.filter(q=>typeof q==="string"&&q.length>0&&row.text.includes(q)).length;
    } catch { /* Raw generation is preserved even when its JSON is invalid. */ }
    if (!raw.parsed) continue;
    const ctx=makeContext({now:row.now,events:row.events,group:row.channel});
    const frames=structuredClone(raw.parsed.frames);
    if (!frames.every((f,i)=>roles.has(f.role)&&valid(row.text,f.span)&&
      f.fields.every(s=>valid(row.text,s)&&s.s>=f.span.s&&s.e<=f.span.e)&&
      (f.parent==null||(Number.isInteger(f.parent)&&f.parent<i&&frames[f.parent]?.role==="task")))) {
      throw new Error("Teacher normalized frames failed secondary evidence validation");
    }
    for (const f of frames) {
      if (f.change?.state==="review" &&
          (row.sender!=="official" || uncertainty.test(row.text) || !changeCue.test(f.span.text)
           || !row.events.some(e=>e.id===f.change.candidates[0]&&e.group===row.channel&&e.status==="active"))) {
        f.change={state:"blocked",candidates:[],reason:"原文、历史或来源未通过门禁"};
      }
    }
    const result=structural(name,frames,ctx,raw.ms);
    for (const [i,f] of result.frames.entries()) {
      const owner=f.sharedTime?f.parent:i;
      const t=result.frames[owner]?.semanticTimes?.[0];
      if (t) f.time={owner,evidence:t.value.evidence,value:t.value.normalized};
    }
    entry.outputs[name]=result;
    entry.measures[name]=measure(row,result);
    validRows.push(entry);
    recognized+=Number(entry.measures[name].value.complete);
  }
  const times=rows.map(r=>teacher.predictions[r.id].ms).sort((a,b)=>a-b);
  const perf={p50:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)]};
  report.teacherComparisons[name]={variant:teacher.variant,compact,peakRssKiB:teacher.peakRssKiB,weightBytes:teacher.weightBytes,
    packages:teacher.packages,files:teacher.files,valid:validRows.length,total:rows.length,fullSet:report.examples.length,
    jsonParsed:syntax,evidence:[evidenceCorrect,quotes],complete:recognized,
    strict:validRows.filter(r=>r.measures[name].value.labelComplete).length,perf,
    baselineSameInputs:Object.fromEntries(["Claude","R9-full","Unified"].filter(n=>rows[0].outputs[n]).map(n=>[n,counts(rows,n)])),
    onValidRows:validRows.length?Object.fromEntries(["R9-full",name].map(n=>[n,counts(validRows,n)])):{},
  };
  report.teachers[name]=teacher.predictions;
}
writeFileSync(output,gzipSync(JSON.stringify(report)+"\n"));
console.log(JSON.stringify(report.teacherComparisons,null,2));
