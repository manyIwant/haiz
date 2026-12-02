import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { CASES, NOW as NOW_A } from "../samples/blind4a.mjs";
import { GROUPS, MESSAGES, NOW as NOW_B } from "../samples/blind4b-r2.mjs";
import { score as score4B } from "../ml/challenge-lib.mjs";
import { makeContext } from "../../web/src/intel/context.ts";
import { decodeStructure } from "../../web/src/intel/structure/decode.ts";
import { openStructure } from "./ort.mjs";
import { score, summary } from "./scoring.mjs";

const [legacy, modelDirectory, output] = process.argv.slice(2);
const old = readFileSync(legacy, "utf8").trim().split("\n").map(JSON.parse).filter((r) => r.split === "holdout");
const report = {};
const exempt = (r) => r === "conditional_exemption" || r === "completed_exemption";
function view(r, stamp) {
  const items = r.tasks.map((t) => ({ id: stamp+"-"+t.index, title:t.title, kind:t.kind, span:t.span.text,
    start:t.time?.value.start, deadline:Boolean(t.time?.value.deadline), materials:t.objects.map((s) => s.text),
    requirements:t.requirements.map((s) => s.text), exceptions:[] }));
  const changes = r.selected.flatMap((f) => {
    if (exempt(f.role)) return [{ op:"exempt",span:f.span.text }];
    if (f.change?.state !== "review") return [];
    const candidates = f.change.candidates;
    const explicit = f.change.reason === "匹配原文对象，等待确认";
    return [{ op:f.role,span:f.span.text,target:f.fields.find((s)=>s.type==="target")?.text,
      match:explicit && candidates.length === 1 ? candidates[0] : null, alternatives:candidates, newStart:f.time?.value.start }];
  });
  return { items,changes,irrelevant:!items.length && !changes.length };
}
function r6Gold(row) {
  const roles = { item:"task",attach:"requirement",none:"uncertain",exempt:"exempt" };
  let owner = null;
  return { ...row,sender:"unknown", frames:row.units.map((u,i) => {
    if (u.role === "item") owner = i;
    return { ...u,role:roles[u.role] ?? u.role,parent:u.role==="attach"?owner:null,fields:[] };
  }) };
}
for (const name of ["joint","distilled"]) {
  const model = await openStructure(resolve(modelDirectory,name));
  try {
    const fourA = [];
    for (const sample of CASES) {
      const steps = [], events = [];
      for (const [i,s] of sample.steps.entries()) {
        const timestamp = NOW_A.slice(0,11)+s.t;
        const ctx = makeContext({ now:timestamp,events,group:"R7 4-A" });
        const trust = s.from ? (/^老师/.test(s.from) ? "official" : "peer") : "unknown";
        const result = await decodeStructure(s.text,ctx,model,{ source:trust });
        const reading = view(result,sample.id+"-"+i);
        steps.push(reading);
        for (const it of reading.items) events.push({ ...it,notes:[...it.requirements],group:ctx.group,lastMentionAt:ctx.now.getTime() });
        // The legacy rubric grades a hypothetical history after user-confirmed proposals.
        for (const c of reading.changes) {
          const id = events.findIndex((e)=>e.id===c.match);
          if (id < 0) continue;
          if (c.op==="cancel") events.splice(id,1);
          if (c.op==="reschedule" && c.newStart) events[id].start=c.newStart;
        }
      }
      const [pass,why] = sample.expect({ steps,final:events });
      fourA.push({ id:sample.id,pass,why,steps });
    }
    const fourB = [];
    for (const msg of MESSAGES) {
      const g = GROUPS[msg.group];
      const result = await decodeStructure(msg.text,makeContext({ now:NOW_B,events:g.events ?? [],group:"R7 4-B" }),model);
      const answer = view(result,msg.id);
      fourB.push({ id:msg.id, score:score4B(g,answer), answer });
    }
    const r6 = [];
    for (const sample of old) {
      const result = await decodeStructure(sample.text,makeContext({ now:NOW_B }),model);
      const value = score(r6Gold(sample),{ frames:result.selected,starts:result.selected.slice(1).map((f)=>f.span.s) });
      r6.push({ id:sample.id,ms:result.ms,value });
    }
    report[name] = { sha256:model.meta.sha256, fourA:{ pass:fourA.filter((r)=>r.pass).length,n:fourA.length,rows:fourA },
      fourB:{ pass:fourB.filter((r)=>r.score.ok).length,n:fourB.length,rows:fourB },
      r6Holdout:{ reannotated:true,overall:summary(r6),rows:r6 } };
  } finally { await model.release(); }
}
writeFileSync(output,JSON.stringify(report,null,2)+"\n");
