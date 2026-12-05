import { readFileSync,writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync,gunzipSync } from "node:zlib";
import { makeContext } from "../../../web/src/intel/context.ts";
import { decodeFieldStudy } from "../../../web/src/intel/fields/decode.ts";
import { structural } from "../../../web/src/intel/fusion/adapters.ts";
import { score } from "../../r7/scoring.mjs";
import { loadClause } from "../../r6/ort.mjs";

const [fixture,weights,out,baselineFile]=process.argv.slice(2);
if (!out) throw Error("Usage: oracle-plans FIXTURE R9_DIR OUTPUT.gz [FROZEN.gz]");
const raw=readFileSync(fixture);
const fp=createHash("sha256").update(raw).digest("hex");
const baseline=baselineFile?JSON.parse(gunzipSync(readFileSync(baselineFile))):null;
if (baseline&&baseline.hash!==fp) throw Error("Evaluation fixture hash mismatch");
const foundation=await loadClause(weights);
if (baseline&&baseline.meta.r9!==foundation.meta.sha256) throw Error("Evaluation checkpoint mismatch");
const messages=raw.toString().trim().split("\n").map(JSON.parse);
const report=[];
const expandedLattice=process.env.HAIZ_EXPANDED_LATTICE==="1";
try {
  for (const row of messages) {
    const context=makeContext({now:row.now??"2026-11-30T16:00:00+08:00",
      group:row.channel??row.events?.[0]?.group,events:row.events});
    const decoded=await decodeFieldStudy(row.text,context,foundation,null,{source:row.sender,expandedLattice});
    const candidates=decoded.inherited.candidates.map(plan=>{
      const output=structural(plan.name,plan.frames,context,0);
      const result=score(row,output);
      return {name:plan.name,rankingScore:plan.score,terms:plan.terms,output,result};
    });
    report.push({id:row.id,group:row.group,split:row.split,category:row.category,sender:row.sender,text:row.text,candidates});
  }
} finally {await foundation.sess.release();}
const aggregate=(rows)=>({
  messages:rows.length, default:rows.filter(r=>r.candidates[0]?.result.complete).length,
  oracle:rows.filter(r=>r.candidates.some(p=>p.result.complete)).length,
  strictDefault:rows.filter(r=>r.candidates[0]?.result.labelComplete).length,
  strictOracle:rows.filter(r=>r.candidates.some(p=>p.result.labelComplete)).length,
  averageDistinctPlans:rows.reduce((n,r)=>n+r.candidates.length,0)/Math.max(1,rows.length)
});
const categories=[...new Set(report.map(r=>r.category).filter(Boolean))];
const stats={...aggregate(report),byCategory:Object.fromEntries(categories.map(c=>[c,aggregate(report.filter(r=>r.category===c))]))};
writeFileSync(out,gzipSync(JSON.stringify({dataSha256:fp,modelSha256:foundation.meta.sha256,expandedLattice,stats,rows:report})+"\n"));
console.log(JSON.stringify(stats,null,2));
