import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { makeContext } from "../../web/src/intel/context.ts";
import { readTime } from "../../web/src/intel/time.ts";
import { representTime } from "../../web/src/intel/fields/time.ts";

const [packageRoot,out]=process.argv.slice(2);
const require=createRequire(packageRoot+"/package.json");
const ms=require("@microsoft/recognizers-text-date-time");
const now=new Date(2026,10,29,20,0);
const ctx=makeContext({now:"2026-11-29T20:00:00"});
const fixtures=JSON.parse(readFileSync(new URL("./time-fixtures.json",import.meta.url)));
const results=fixtures.map(([text,expression,kind,date,clock])=>{
  const s=text.indexOf(expression),e=s+expression.length;
  const semantic=representTime({text:expression,s,e},ctx);
  return {text,expression,kind,date,clock,semantic,core:readTime(text,ctx)??null,
    microsoft:ms.recognizeDateTime(text,ms.Culture.Chinese,ms.DateTimeOptions.None,now),
    microsoftOnKnownSpan:ms.recognizeDateTime(expression,ms.Culture.Chinese,ms.DateTimeOptions.None,now)};
});
writeFileSync(out,JSON.stringify({microsoftVersion:require("@microsoft/recognizers-text-date-time/package.json").version,results},null,2)+"\n");
console.log(JSON.stringify({cases:results.length,coreDetected:results.filter(r=>r.core).length,
  coreFull:results.filter(r=>r.core?.span.text===r.expression).length,
  microsoftDetected:results.filter(r=>r.microsoft.length).length,
  microsoftFull:results.filter(r=>r.microsoft.some(x=>x.text===r.expression)).length,
  r10GoldSpanType:results.filter(r=>r.semantic.type===r.kind).length,
  r10DatedClock:results.filter(r=>r.date&&r.clock&&r.semantic.knownDate===r.date&&r.semantic.knownClock===r.clock).length,
  datedClockTotal:results.filter(r=>r.date&&r.clock).length}));
