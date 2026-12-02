// Categorize the first missing stage in shared object recovery, with the frozen holdout output.
import { readFileSync, writeFileSync } from "node:fs";

const [input, output] = process.argv.slice(2);
const report = JSON.parse(readFileSync(input,"utf8"));
const gold = new Map(report.gold.map((row) => [row.id,row]));
const isMatch = (g,p) => Math.max(0,Math.min(g.e,p.e)-Math.max(g.s,p.s))/
  (Math.max(g.e,p.e)-Math.min(g.s,p.s)) >= .45;
const results = {};
for (const route of ["char-expanded","char-joint","distilled-joint","distilled-no-link-head","distilled-fusion"]) {
  const counts = {};
  const rows = [];
  for (const row of report.rows[route].results) {
    const sample = gold.get(row.id);
    for (const frame of sample.frames.filter((f)=>f.role==="shared_object")) {
      const owner = sample.frames[frame.parent];
      const inspection = row.output;
      if (!inspection) continue;
      const candidates = inspection.candidates?.some((r)=>r.cuts.some((cut)=>Math.abs(cut-frame.s)<=1));
      const spans = inspection.frames.filter((f)=>isMatch(frame,f.span));
      const selected = spans.find((f)=>f.role==="shared_object");
      const reason = !candidates && !spans.length ? "candidate boundary missing" : !spans.length ? "candidate rejected"
        : !selected ? "shared object role missing" : !selected.fields.some((f)=>f.type==="object") ? "object span missing"
        : selected.parent == null || !isMatch(owner,inspection.frames[selected.parent].span) ? "owner missing or another task"
        : !selected.action ? "parent action span missing" : "recognized";
      counts[reason] = (counts[reason] ?? 0)+1;
      rows.push({ id:row.id,text:sample.text,sharedObject:sample.text.slice(frame.s,frame.e),reason });
    }
  }
  results[route] = { counts, rows };
}
writeFileSync(output,JSON.stringify(results,null,2)+"\n");
