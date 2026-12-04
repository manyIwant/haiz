import { readFileSync,writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { uncertainty,changeCue } from "../../../web/src/intel/fusion/adapters.ts";

const [plansFile,teacherFile,gateFile,output]=process.argv.slice(2);
if (!output) throw Error("Usage: check_teacher_routing PLANS.gz TEACHER.json GATE.json OUT.json");
const plans=JSON.parse(gunzipSync(readFileSync(plansFile)));
const teacher=JSON.parse(readFileSync(teacherFile));
const gate=JSON.parse(readFileSync(gateFile));
const gateEntry=Object.values(gate.suites).find(s=>s.dataSha256===plans.dataSha256&&s.teacherRunSha256===teacher.teacherRunSha256);
if (!gateEntry||teacher.dataSha256!==plans.dataSha256) throw Error("Incompatible teacher inputs");
const evidence=new Map(gateEntry.kept.map(e=>[e.id,e.candidates]));
const included=new Map(teacher.messages.map(r=>[r.id,r]));
const contains=(a,b)=>a.s<=b.s&&a.e>=b.e;
const match=(a,b)=>Math.max(a.s,b.s)<Math.min(a.e,b.e);
const identity=f=>f.role+":"+f.span.s+":"+f.span.e;
const unrelated=(frames,bounds)=>frames.filter(f=>!match(f.span,bounds)).map(identity).join("|");
const hazardous=new Set(["cancel","reschedule","negation","defer","uncertain","conditional_exemption","completed_exemption"]);
const traced=[];

for (const row of plans.rows.filter(r=>included.has(r.id))) {
  const baseline=row.candidates[0];
  const pairs=evidence.get(row.id)??[];
  const p=pairs.length===1?pairs[0]:undefined;
  let selected=baseline;
  if (p&&!uncertainty.test(row.text)&&!changeCue.test(row.text)) {
    const bounds={s:Math.min(p.condition.s,p.execution.s),e:Math.max(p.condition.e,p.execution.e)};
    const explain=f=>f.role==="task"&&contains(f.span,bounds)&&f.fields.some(a=>a.type==="action"&&match(a,p.execution));
    const displaced=baseline.output.frames.filter(f=>match(f.span,bounds));
    if (!displaced.some(f=>hazardous.has(f.role))&&!baseline.output.frames.some(explain)) {
      const other=unrelated(baseline.output.frames,bounds);
      const alternative=row.candidates.find(c=>unrelated(c.output.frames,bounds)===other&&c.output.frames.some(explain)&&
        c.output.frames.filter(f=>match(f.span,bounds)).length===1);
      if (alternative) selected=alternative;
    }
  }
  traced.push({id:row.id,text:row.text,switched:selected!==baseline,base:baseline.result,candidate:selected.result,
    ...(selected!==baseline?{originalFrames:baseline.output.frames,selectedFrames:selected.output.frames}:{})});
}
if (traced.length!==included.size) throw Error("Some selected teacher rows were not scored");
const metrics=key=>Object.fromEntries(["complete","labelComplete","tp","fp","fn"].map(m=>
  [m,traced.reduce((n,row)=>n+Number(row[key][m]),0)]).concat([["highRiskMessages",traced.filter(r=>r[key].highRisk>0).length]]));
const stats={dataSha256:plans.dataSha256,n:traced.length,switched:traced.filter(r=>r.switched).length,
  base:metrics("base"),candidate:metrics("candidate")};
writeFileSync(output,JSON.stringify({...stats,traced})+"\n");
console.log(JSON.stringify(stats,null,2));
