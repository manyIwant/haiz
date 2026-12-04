import { gunzipSync, gzipSync } from "node:zlib";
import { readFileSync, writeFileSync } from "node:fs";
import { makeContext } from "../../web/src/intel/context.ts";
import { uncertainty } from "../../web/src/intel/fusion/adapters.ts";
import { fuseFields } from "../../web/src/intel/fusion/policy.ts";
import { overlap, valid } from "../../web/src/intel/fusion/types.ts";
import { counts, measure } from "../fusion/metrics.mjs";
import { matchSpans } from "../r7/scoring.mjs";

const [baseline, glinerFile, nliFile, glinerVerification, nliVerification, output] = process.argv.slice(2);
if (!output) throw new Error("Usage: fuse-external BASELINE.gz GLINER NLI GLINER_VERIFY NLI_VERIFY OUT.gz");
const report = JSON.parse(gunzipSync(readFileSync(baseline)));
const read = path => JSON.parse(readFileSync(path, "utf8"));
const gliner = read(glinerFile), nli = read(nliFile);
const verification = [read(glinerVerification), read(nliVerification)].map(({model_dir, ...publicMetadata}) => publicMetadata);
for (const [i, run] of [gliner, nli].entries()) {
  const files = verification[i].snapshot.files;
  if (report.hash !== run.data_sha256 ||
      report.examples.length !== Object.keys(run.predictions).length ||
      report.examples.some(r => !(r.id in run.predictions)) ||
      !files.some(f=>f.path.endsWith(".safetensors")||f.path.endsWith(".bin")) ||
      files.filter(f=>f.path.endsWith(".safetensors")||f.path.endsWith(".bin"))
        .some(f=>run.weight_sha256[f.path]!==f.sha256)) {
    throw new Error("Teacher evaluation does not match diagnostic or verified snapshots");
  }
}
const sup = /取消|暂缓|先暂停|可免|免交|免做|免拿|不用|不必|无需|别再|不要|不许/;
const eligibleRoles = new Set(["task", "requirement", "negation", "conditional_exemption", "completed_exemption", "reschedule", "cancel"]);
const nliCutoff = .80;
const donorCutoff = .50;
const dims = ["char", "whitespace", "zh"];
const key = f => [f.type, f.s, f.e].join("/");

function glinerFields(raw, entities) {
  const codepoint = [...raw];
  return Object.entries(entities).flatMap(([type, fs]) => fs.map(f => {
    const s = codepoint.slice(0,f.start).join("").length;
    const e = codepoint.slice(0,f.end).join("").length;
    return {type,s,e,text:f.text,confidence:f.confidence};
  }));
}

function fieldDonor(raw, base, fields, ms) {
  const frames = base.frames.map(f=>({...f,fields:[]}));
  const trace = [];
  for (const field of fields) {
    if (field.type === "task") continue;
    const owners = frames.flatMap((f,i) => eligibleRoles.has(f.role) &&
      field.s >= f.span.s && field.e <= f.span.e ? [i] : []);
    if (!valid(raw,field) || field.confidence < donorCutoff || owners.length !== 1) {
      trace.push({status:"rejected", field, owner:-1, from:"GLiNER",
        reason:owners.length > 1 ? "多个现有结构覆盖证据" : "缺少唯一覆盖证据的结构，或证据校验未通过"});
      continue;
    }
    frames[owners[0]].fields.push(field);
  }
  return {donor:{name:"GLiNER",frames,starts:base.starts,ms},trace};
}

function nliReview(base, reference, claims, guardOnly = false) {
  const trace = [];
  const frames = base.frames.map((f, owner) => {
    const tests = claims.filter(c => c.id.startsWith(reference+"/"+owner+"/"));
    const trigger = tests.find(c =>
      (c.id.endsWith("/task") || c.id.endsWith("/affirmative")) &&
      c.probabilities.CONTRADICTION >= nliCutoff && c.probabilities.ENTAILMENT <= .15);
    if (f.role === "task") {
      const protectedText = sup.test(f.span.text) || uncertainty.test(f.span.text);
      if (protectedText && (trigger || guardOnly)) {
        const reason = guardOnly ? "原文有否定、豁免或不确定线索" : "原文作用域线索与 NLI 矛盾相符，待核对";
        trace.push({owner, status:"withheld", reason, claim:trigger?.id});
        return {...f,role:"uncertain",reviewReason:reason};
      }
      if (trigger || protectedText) trace.push({owner,status:"retained",claim:trigger?.id,
        reason:trigger?"NLI 有矛盾提示，候选原文缺少独立作用域证据":"未达到 NLI 矛盾阈值，保留原候选"});
    }
    if (f.change) trace.push({owner,status:"retained",
      reason:"NLI 命题用于检查语义。沿用原有来源门禁、历史匹配与人工确认",
      claims:tests.map(x=>x.id)});
    return {...f};
  });
  for (const [i,frame] of frames.entries()) {
    if (frame.parent != null && frames[frame.parent]?.reviewReason) {
      frame.parent = null;
      frame.sharedTime = false;
    }
    if (frame.time && frames[frame.time.owner]?.reviewReason && frame.time.owner !== i) {
      frame.time = undefined;
      frame.sharedTime = false;
    }
    frame.semanticTimes = frame.semanticTimes?.filter(t=>t.owner===i||!frames[t.owner]?.reviewReason);
  }
  return {output:{...base,frames:frames.map(f=>({...f}))},trace};
}

const stats = {};
const totalGoldFields = row => row.frames.reduce((n,f)=>n+f.fields.length,0);
function glinerMeasure(row, fields) {
  const goldTypes = row.frames.flatMap(f=>f.fields);
  const byType = new Map(goldTypes.map(f=>[key(f),f]));
  const actual = fields.filter(f=>f.type !== "task" && valid(row.text,f));
  const matches = a => goldTypes.filter(g=>g.type===a.type && overlap(g,a) / Math.max(g.e-g.s,a.e-a.s) >= .5);
  const fieldKeys = new Set(actual.map(key));
  const exact = [...fieldKeys].filter(k=>byType.has(k));
  const goldMatched = [...new Set(goldTypes.filter(g=>actual.some(a=>matches(a).includes(g))).map(key))];
  const goldTasks = row.frames.filter(f=>f.role==="task");
  const taskSpans = fields.filter(f=>f.type==="task"&&valid(row.text,f));
  const matched = matchSpans(goldTasks,taskSpans).size;
  return {produced:fieldKeys.size, exact, tolerant:goldMatched, fieldTotal:byType.size,
    taskAnchors:[matched,taskSpans.length,goldTasks.length],
    missed:[...byType].filter(([k])=>!fieldKeys.has(k)).map(([,f])=>f),
    unconfirmed:actual.filter(f=>!byType.has(key(f)))};
}
function recordMeasure(row, joint, raw) {
  const gold = row.frames.filter(f=>f.role==="task");
  const records = (joint.campus_notice??[]).filter(x=>x.task).map(x => ({
    span:glinerFields(raw,{task:[x.task]})[0],
    fields:glinerFields(raw,Object.fromEntries(Object.entries(x).filter(([k,v])=>k!=="task"&&Array.isArray(v)))),
  })).filter(x=>valid(raw,x.span));
  const pairs = matchSpans(gold,records);
  const owned = [...pairs].reduce((n,[g,p])=>n + gold[g].fields
    .filter(f=>records[p].fields.some(h=>key(f)===key(h)&&valid(raw,h))).length,0);
  const goldRelationCount = gold.reduce((n,f)=>n+Number(f.fields.some(a=>a.type==="action")&&f.fields.some(a=>a.type==="object")),0)
    + row.frames.filter(f=>f.role==="requirement"&&f.parent!==null).length
    + row.frames.filter(f=>f.role.endsWith("_exemption")).length;
  return {matches:pairs.size,anchors:records.length,taskGold:gold.length,
    relations:Object.values(joint.relation_extraction??{}).reduce((n,r)=>n+r.length,0),goldRelationCount,owned};
}

const variants = ["E-external-span","F-external-nli","G-external","G-Core-only","F-scope-only"];
for (const entry of report.examples) {
  const {row,outputs,id} = entry;
  const original = outputs["R9-full"], fast = outputs.Claude;
  const prediction = gliner.predictions[id], inference = nli.predictions[id];
  const claims = inference.output.candidates;
  const raw = row.text;
  const ctx = makeContext({now:"2026-11-29T20:00:00+08:00",events:row.events,group:row.events?.[0]?.group??"Fusion"});
  const fields = Object.fromEntries(dims.map(v=>[v,glinerFields(raw,prediction.output[v].entities)]));
  const add = (base, donors = []) => {
    const {donor,trace} = fieldDonor(raw,base,fields.char,prediction.ms);
    const fused = fuseFields(raw,base,[...donors,donor],ctx,row.sender);
    return {...fused.output,ms:base.ms+prediction.ms,trace:[...trace,...fused.trace]};
  };
  const review = (base, name, guardOnly = false) => {
    const updated = nliReview(base,name,claims,guardOnly);
    return {...updated.output,trace:[...base.trace??[],...updated.trace],ms:base.ms+(guardOnly?0:inference.ms)};
  };
  const useCoreHistory = row.sender==="official" && !uncertainty.test(raw) && fast.frames.some(f =>
    f.change?.state==="review" && f.change.candidates?.length && valid(raw,f.span)) &&
    !original.frames.some(f=>f.change?.state==="review"&&f.change.candidates?.length);
  const anchor = useCoreHistory?fast:original;
  const other = anchor===fast?original:fast;
  const without = fuseFields(raw,anchor,[other],ctx,row.sender);
  outputs["E-external-span"] = add(original);
  outputs["F-external-nli"] = review(original,"R9-full");
  outputs["G-Core-only"] = {...without.output,trace:without.trace};
  outputs["G-external"] = review(add(anchor,[other]),anchor.name);
  outputs["F-scope-only"] = review(original,"R9-full",true);
  const reason = useCoreHistory ? "Claude 具有已确认来源和历史候选的审核建议，采用其整条结构"
    : "沿用 R9 的事项结构，Claude 仅补充可核对字段";
  for (const name of ["G-Core-only","G-external"]) outputs[name].notes=[...outputs[name].notes??[],reason];
  for (const name of variants) {
    outputs[name].name = name;
    entry.measures[name] = measure(row,outputs[name]);
  }
  const support = Object.fromEntries(dims.map(v=>[v,glinerMeasure(row,fields[v])]));
  const goldKeys = new Set(row.frames.flatMap(f=>f.fields.map(key)));
  const originalKeys = new Set(original.frames.flatMap(f=>f.fields.filter(x=>valid(raw,x)).map(key)));
  const union = new Set([...originalKeys,...support.char.exact]);
  const taskGold = row.frames.filter(x=>x.role==="task");
  const r9Tasks = original.frames.flatMap((x,i)=>x.role==="task"?[{...x,index:i}]:[]);
  const claudeTasks = fast.frames.flatMap((x,i)=>x.role==="task"?[{...x,index:i}]:[]);
  const candidateHits = { "R9-full":new Set([...matchSpans(taskGold,r9Tasks).values()].map(i=>r9Tasks[i].index)),
    Claude:new Set([...matchSpans(taskGold,claudeTasks).values()].map(i=>claudeTasks[i].index)) };
  const opinions = claims.filter(c=>c.id.endsWith("/task")).map(c=>{
    const [engine,index] = c.id.split("/");
    return {...c, matchesGoldTask:candidateHits[engine].has(Number(index))};
  });
  const history = claims.filter(c=>c.id.includes("/history/")).map(c=>({...c,
    goldEvent:Boolean(row.target&&c.id.endsWith("/"+row.target))}));
  const differences = Object.fromEntries(Object.entries(outputs).map(([name,output]) => {
    const predicted = output.frames.filter(x=>x.role==="task");
    const matched = matchSpans(taskGold,predicted);
    const found = new Set(matched.values());
    return [name,{missing:taskGold.filter((_,i)=>!matched.has(i)), extra:predicted.filter((_,i)=>!found.has(i))}];
  }));
  stats[id] = {support,joint:recordMeasure(row,prediction.output.joint,raw),opinions,history,
    differences, rawFieldOracle:[...union].filter(k=>goldKeys.has(k)).length,r9ExactUnique:[...originalKeys].filter(k=>goldKeys.has(k)).length,
    exactNew:support.char.exact.filter(k=>!originalKeys.has(k)), goldFields:goldKeys.size};
}

for (const name of variants) report.metrics[name]=counts(report.examples,name);
const tally = (items,select) => items.reduce((a,x)=>a+Number(select(x)),0);
const entries = report.examples;
const diagnostic = Object.values(stats);
const probes = Object.values(nli.predictions).flatMap(x=>x.output.hypotheses);
const changes = (name, reference) => {
  const gained=entries.filter(e=>!e.measures[reference].value.complete&&e.measures[name].value.complete).map(e=>e.id);
  const regressed=entries.filter(e=>e.measures[reference].value.complete&&!e.measures[name].value.complete).map(e=>e.id);
  return {gained,regressed,
    fieldsUp:tally(entries,e=>e.measures[name].owned.filter(k=>!e.measures[reference].owned.includes(k)).length),
    fieldsDown:tally(entries,e=>e.measures[reference].owned.filter(k=>!e.measures[name].owned.includes(k)).length),
    highRiskDelta:report.metrics[name].highRisk-report.metrics[reference].highRisk};
};
const family = ["Claude","R9-full",...variants.slice(0,3)];
const original = family.slice(0,2);
const oracle = names => ({
  complete:tally(entries,e=>names.some(n=>e.measures[n].value.complete)),
  owned:tally(entries,e=>new Set(names.flatMap(n=>e.measures[n].owned)).size),
  fields:tally(entries,e=>totalGoldFields(e.row)),
});
const types = Object.fromEntries([...new Set(probes.map(p=>p.gold))].map(label=>
  [label,[tally(probes,p=>p.gold===label&&p.gold===p.actual),tally(probes,p=>p.gold===label)]]));
const reportNli = {correct:tally(probes,p=>p.gold===p.actual),count:probes.length,types,
  candidateTasks:["R9-full","Claude"].map(name=>{
    const values=diagnostic.flatMap(s=>s.opinions).filter(c=>c.id.startsWith(name+"/"));
    return {engine:name,found:values.length,baselineMatched:tally(values,v=>v.matchesGoldTask),
      baselineUnmatched:tally(values,v=>!v.matchesGoldTask),
      entailMatched:tally(values,v=>v.matchesGoldTask&&v.actual==="ENTAILMENT"),
      entailUnmatched:tally(values,v=>!v.matchesGoldTask&&v.actual==="ENTAILMENT")};
  })};
report.external = {
  verification,
  runtime:[gliner,nli].map(({model,device,packages,predictions})=>({model,device,packages,
    p50:Object.values(predictions).map(x=>x.ms).sort((a,b)=>a-b)[Math.floor(entries.length/2)]})),
  stats,variants,
  oracle:{baseline:oracle(original),withTeachers:oracle(family),
    rawFieldUnion:[tally(diagnostic,x=>x.r9ExactUnique),tally(diagnostic,x=>x.rawFieldOracle),tally(diagnostic,x=>x.goldFields)]},
  deltas:Object.fromEntries(variants.map(name=>[name,{relativeR9:changes(name,"R9-full"),
    relativeClaude:changes(name,"Claude"),relativeCoreFusion:changes(name,"G-Core-only")}])),
  gliner:Object.fromEntries(dims.map(v=>[v,{exact:tally(diagnostic,x=>x.support[v].exact.length),
    tolerant:tally(diagnostic,x=>x.support[v].tolerant.length),produced:tally(diagnostic,x=>x.support[v].produced),
    gold:tally(diagnostic,x=>x.support[v].fieldTotal),taskAnchors:[0,1,2].map(i=>tally(diagnostic,x=>x.support[v].taskAnchors[i]))}])),
  joint:Object.fromEntries(["matches","anchors","taskGold","relations","goldRelationCount","owned"]
    .map(key=>[key,tally(diagnostic,x=>x.joint[key])])),
  nli:reportNli,
};
report.teachers={...report.teachers, gliner:gliner.predictions, erlangshen:nli.predictions};
writeFileSync(output,gzipSync(JSON.stringify(report)+"\n"));
console.log(JSON.stringify({nli:reportNli,gliner:report.external.gliner,oracle:report.external.oracle,
  joint:report.external.joint,metrics:Object.fromEntries(variants.map(n=>[n,[report.metrics[n].complete,report.metrics[n].fields.owned,report.metrics[n].highRisk]])),
  deltas:report.external.deltas},null,2));
