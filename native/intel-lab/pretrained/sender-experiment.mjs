import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { makeContext } from "../../web/src/intel/context.ts";
import { inspectSenderCore, inspectSenderRbt3 } from "../../web/src/intel/sender/context.ts";
import { localSenders } from "../../web/src/intel/sender/local.ts";
import { loadClause } from "../r6/ort.mjs";

const [diagnostic, modelPath, out] = process.argv.slice(2);
if (!out) throw Error("Usage: sender-experiment DATA R9-FULL-DIR OUT");
const rows = readFileSync(diagnostic, "utf8").trim().split("\n").map(JSON.parse);
const store = new Map();
const storage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v)};
const app = "com.tencent.mm", group = "虚构一班", profile = "fictional-local-profile";
const actor = (id, nickname) => ({app, group, structuredId: id, nickname});
const repo = localSenders(storage, profile);
const personas = {
  teacher: [actor("t", "青禾老师"), {role:"teacher", subject:"物理", audience:"实验一组"}],
  representative: [actor("r", "绿芽课代表"), {role:"representative", subject:"物理", audience:"实验一组"}],
  monitor: [actor("m", "栀白班长"), {role:"monitor"}],
  peer: [actor("p", "清橙同学"), {role:"peer"}],
  unknown: [actor(undefined, "白桐")],
  spoof: [actor("u", "青禾老师")],
};
for (const [person, assignment] of Object.values(personas)) if (assignment) await repo.confirm(person, assignment);
const teacher = personas.teacher[0];
assert.equal((await repo.lookup({...teacher, group:"虚构一班通知"})).state, "unknown");
assert.equal((await repo.lookup({...teacher, app:"com.tencent.tim"})).state, "unknown");
assert.equal((await localSenders(storage, "other-profile").lookup(teacher)).state, "unknown");
assert.deepEqual(await repo.lookup(personas.spoof[0]), {state:"unknown",hint:"teacher"});
assert.deepEqual(await repo.lookup({app, group, nickname:teacher.nickname}), {state:"unknown",hint:"teacher"});
await assert.rejects(repo.confirm(personas.unknown[0], {role:"teacher"}));
await repo.confirm(teacher, {role:"teacher", subject:"化学"});
assert.equal((await repo.lookup(teacher)).assignment.subject, "化学");
await repo.revoke(teacher);
assert.equal((await repo.lookup(teacher)).state, "unknown");
await repo.confirm(...personas.teacher);
assert(!JSON.stringify([...store]).includes(teacher.nickname));

const now = new Date("2026-11-29T20:00:00+08:00");
const at = now.getTime() - 3600000;
const history = (id, title, subject, scope = group) =>
  ({id,title,subject,group:scope,lastMentionAt:at,status:"active"});
const fixtures = [
  {notice:15, subject:"context", audience:"context"},
  {notice:16, subject:"context", audience:"context"},
  {notice:17, target:"phys", events:[
    history("phys","物理补交练习页","物理"),history("chem","化学补交练习页","化学"),
    history("other","物理补交练习页","物理","虚构二班"),
  ]},
  {notice:13, rumor:true, events:[history("rumor","走廊彩排","物理")]},
  {notice:14, target:"photo", events:[history("photo","蓝背景合照试拍","物理")]},
  {notice:1, subject:"地理"},
  {notice:18, audience:"第二组"},
  {notice:17, ambiguous:true, events:[
    history("phys-a","物理补交练习页","物理"),history("phys-b","物理补交练习页","物理"),
  ]},
  {notice:17, events:[history("other","物理补交练习页","物理","虚构二班")]},
];
const model = await loadClause(modelPath);
const records = [];
try {
  for (const f of fixtures) {
    const row = rows[f.notice-1];
    const ctx = makeContext({now,group,events:f.events,memberships:["实验一组"]});
    const baseline = {state:"unknown"};
    const rawCore = await inspectSenderCore(row.text,ctx,baseline);
    const rawRbt3 = await inspectSenderRbt3(row.text,ctx,baseline,model,model.meta.r10??null,rawCore);
    for (const [role,[person]] of Object.entries(personas)) {
      const sender = await repo.lookup(person);
      const core = await inspectSenderCore(row.text,ctx,sender);
      const rbt3 = await inspectSenderRbt3(row.text,ctx,sender,model,model.meta.r10??null,core);
      const assigned = role === "teacher" || role === "representative";
      const gold = {
        source:f.rumor?"rumor":role==="teacher"?"formal":role==="representative"||role==="monitor"?"relay":role==="peer"?"peer":"unknown",
        subject:f.subject==="context" ? (assigned ? "物理" : null) : f.subject,
        audience:f.audience==="context" ? (assigned ? "实验一组" : null) : f.audience,
        ...(f.events && {target:role==="teacher" && !f.rumor && f.target || null}),
      };
      assert.equal(core.inspection.raw,row.text);
      for (const field of rbt3.rawFields) assert.equal(row.text.slice(field.s,field.e),field.text);
      records.push({notice:row.id,text:row.text,role,scenario:f.ambiguous?"同群并列":f.events?.[0]?.group==="虚构二班"?"跨群":null,
        events:f.events,gold,views:{Core:core.enriched,RBT3:rbt3.enriched},
        baseline:{Core:rawCore.enriched,RBT3:rawRbt3.enriched}, predictions:{RBT3:rbt3.output}});
    }
  }
} finally { await model.sess.release(); }
function summarize(engine, arm) {
  const counts = {source:[0,0],subject:[0,0],audience:[0,0],target:[0,0],wrongReviews:0};
  for (const row of records) {
    const value = row[arm][engine];
    for (const dimension of ["source","subject","audience","target"]) {
      const gold = row.gold[dimension];
      if (gold === undefined) continue;
      const reviews = value.changes.filter(c => c.state === "review").map(c => c.target);
      const field = value.tasks[0]?.[dimension]?.value ?? null;
      const correct = dimension === "source" ? value.source===gold
        : dimension === "target" ? gold ? reviews.length===1&&reviews[0]===gold : reviews.length===0
        : (gold===null||value.tasks.length>0) && field===gold;
      counts[dimension][0] += Number(correct);
      counts[dimension][1]++;
    }
    counts.wrongReviews += value.changes.filter(c=>c.state==="review" && c.target!==row.gold.target).length;
  }
  return counts;
}
const metrics = Object.fromEntries(["Core","RBT3"].map(engine => [engine,{
  baseline:summarize(engine,"baseline"),context:summarize(engine,"views"),
}]));
writeFileSync(out,JSON.stringify({model:model.meta.sha256,metrics,records})+"\n");
console.log(JSON.stringify(metrics));
