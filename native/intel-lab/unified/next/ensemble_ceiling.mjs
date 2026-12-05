import { readFileSync,writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const [archive,out]=process.argv.slice(2);
if (!out) throw Error("Usage: ensemble_ceiling EVALUATION.gz OUT.json");
const report=JSON.parse(gunzipSync(readFileSync(archive)));
const names=Object.keys(report.nextExperiments.independent);
const base="Unified";
const cohorts=Object.groupBy(report.examples,e=>e.row.category);
function summarize(rows,models) {
  let only=Object.fromEntries(models.map(n=>[n,0]));
  let complete=0,strict=0,fields=0,baseline=0;
  const failed=[];
  for (const row of rows) {
    const accurate=models.filter(n=>row.measures[n].value.complete);
    complete+=Number(accurate.length>0);
    strict+=Number(models.some(n=>row.measures[n].value.labelComplete));
    baseline+=Number(row.measures[base].value.complete);
    fields+=new Set(models.flatMap(n=>row.measures[n].owned)).size;
    if (accurate.length===1) only[accurate[0]]++;
    if (!accurate.length) failed.push(row.id);
  }
  return {messages:rows.length,complete,strict,baseline,ownedFields:fields,only,failed};
}
const full=summarize(report.examples,names);
const deployable=names.filter(n=>n!=="Continual-FP32");
const result={dataSha256:report.hash,models:names,full,oracleInt8:summarize(report.examples,deployable),
  categories:Object.fromEntries(Object.entries(cohorts).map(([k,rows])=>[k,summarize(rows,deployable)]))};
writeFileSync(out,JSON.stringify(result,null,2)+"\n");
console.log(JSON.stringify({full:[full.complete,full.strict],int8:[result.oracleInt8.complete,result.oracleInt8.strict]},null,2));
