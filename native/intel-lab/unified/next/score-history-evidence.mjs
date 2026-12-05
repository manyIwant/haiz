import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import {gunzipSync, gzipSync} from "node:zlib";
import {measure} from "../../fusion/metrics.mjs";
import {historyEvidence,realignHistory,verifyHistory} from "../../../web/src/intel/unified/segment-history.mjs";

const [routeFile, reportFile, outputFile] = process.argv.slice(2);
if (!outputFile) throw Error("Usage: score-history-evidence ROUTES.gz REPORT.json OUTPUT.gz");
const bytes = readFileSync(routeFile);
const route = JSON.parse(gunzipSync(bytes));

function count(rows,key) {
  const result = {complete:0,strict:0,highRisk:0,wrongReview:0,verifiedReview:0,totalExpected:0,wrongRoleOrSpan:0,
    review:0,changed:0,lostCorrectReview:0};
  for (const row of rows) {
    const output = row.outputs[key], baseline = row.outputs.Stable, metrics = row.measures[key];
    const expected = row.row.target;
    const actual = output.frames.filter(f => ["cancel","reschedule"].includes(f.role) && f.change?.state === "review");
    const originallyMatched = row.measures.Stable.history[0];
    result.totalExpected += Number(expected != null);
    result.complete += Number(metrics.value.complete);
    result.strict += Number(metrics.value.labelComplete);
    result.highRisk += Number(metrics.value.highRisk > 0);
    result.verifiedReview += metrics.history[0];
    result.wrongReview += actual.filter(f => !expected || !f.change.candidates.includes(expected)).length;
    result.wrongRoleOrSpan += Math.max(0, actual.length - metrics.history[0] -
      actual.filter(f => !expected || !f.change.candidates.includes(expected)).length);
    result.lostCorrectReview += Math.max(0,originallyMatched-metrics.history[0]);
    result.review += Number(row.review || actual.length > 0);
    result.changed += Number(output.frames.some((f,i) => f.change?.state !== baseline.frames[i].change?.state ||
      f.span.s !== baseline.frames[i].span.s || f.span.e !== baseline.frames[i].span.e));
  }
  return result;
}

const actual = {};
const summary = {};
for (const [suite,rows] of Object.entries(route.sets)) {
  actual[suite] = rows.map(entry => {
    const {row} = entry;
    const stable = entry.outputs["Local-Edit"];
    const outputs = {Stable:stable, Named:verifyHistory(row,stable,false), Referenced:verifyHistory(row,stable,true),
      Realigned:realignHistory(row,stable), LiteralConflict:realignHistory(row,stable,true)};
    return {row,outputs,review:entry.needsReview["Local-Edit"],
      proof:stable.frames.filter(f => f.change?.state === "review").map(f => historyEvidence(row,f)),
      measures:Object.fromEntries(Object.entries(outputs).map(([key,output]) => [key,measure(row,output)]))};
  });
  summary[suite] = Object.fromEntries(["Stable","Named","Referenced","Realigned","LiteralConflict"].map(key => [key,count(actual[suite],key)]));
}
const details = {source: createHash("sha256").update(bytes).digest("hex"),summary};
writeFileSync(reportFile,JSON.stringify(details,null,2)+"\n");
writeFileSync(outputFile,gzipSync(JSON.stringify({...details,actual})+"\n"));
console.log(JSON.stringify(summary));
