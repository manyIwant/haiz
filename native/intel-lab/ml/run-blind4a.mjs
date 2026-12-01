// Blind 4-A (single run) and the Blind 4-B time-base rerun, on the frozen exp.3 Core and model.
// Multi-message cases are fed in time order; after each message every proposed change that matched an
// arrangement is treated as confirmed and applied, and new items become arrangements, so later messages see them.
import { writeFileSync } from "node:fs";
import { CASES, NOW as NOW_A } from "../samples/blind4a.mjs";
import * as B from "../samples/blind4b-r2.mjs";
import { setOn, view, score, coreWithModel, relate, makeContext, clauses, clean, guess, meta } from "./challenge-lib.mjs";
import { setSplitMode } from "../../web/src/intel/engine.ts";
// round 5 · regression use: HAIZ_CLAUSE_DIR picks the model, HAIZ_SPLIT the split route, HAIZ_OUT the output file
// (the frozen exp.3 report used the defaults: bundled model, results/blind4a/run.json)
if (process.env.HAIZ_SPLIT) setSplitMode(process.env.HAIZ_SPLIT);
const OUT = process.env.HAIZ_OUT ?? "../results/blind4a/run.json";

const PLACE = /(大厅|教室|楼|室|馆|场|门口)/;
function apply(events, v, at) {
  for (const it of v.items) {
    if (it.dup) { const e = events.find((x) => x.id === it.dup); if (e) e.lastMentionAt = at; continue; }
    events.push({ id: it.id, title: it.title, kind: it.kind, start: it.start, deadline: it.deadline, place: it.place, notes: [...it.requirements, ...it.exceptions], lastMentionAt: at, status: "active" });
  }
  for (const c of v.changes) {
    const e = events.find((x) => x.id === c.match); if (!e) continue;
    e.lastMentionAt = at;
    if (c.op === "reschedule") { if (c.newStart) e.start = c.newStart; if (c.amend) e.notes.push(c.amend); }
    else if (c.op === "cancel" || c.op === "retract") events.splice(events.indexOf(e), 1);
    else { const n = c.amend ?? c.span ?? ""; e.notes.push(n); if (c.op === "amend" && PLACE.test(n)) { const m = /([一-龥A-Za-z0-9]{1,8}(?:大厅|教室|楼|室|馆|场|门口))/.exec(n); if (m) e.place = m[1]; } }
  }
}
const out = { at: new Date().toISOString(), tz: process.env.TZ ?? null, model: { sha256: meta.sha256, t: meta.t }, A: [], B: [] };
for (const c of CASES) {
  const row = { id: c.id, answer: c.answer, steps: c.steps };
  for (const sys of ["core", "model"]) {
    setOn(sys === "model");
    const events = [], steps = [];
    for (const s of c.steps) {
      const now = NOW_A.slice(0, 11) + s.t;
      const ctx = makeContext({ now, events: events.map((e) => ({ ...e })), group: "高二（3）班", sender: s.from ?? undefined });
      const cs = clauses(clean(s.text));
      const gs = await guess(cs.map((x, i) => ({ prev: i ? cs[i - 1].text : "", text: x.text })));
      const why = [];
      const v = view(relate(await coreWithModel(s.text, ctx, why, 10000), ctx));
      steps.push({ ...v, clauses: cs.map((x, i) => ({ text: x.text, model: `${gs[i].role} ${gs[i].p.toFixed(2)} / ${gs[i].kind} ${gs[i].kp.toFixed(2)}` })) });
      apply(events, v, Date.parse(now));
    }
    const r = { steps, final: events };
    const [pass, why] = c.expect(r);
    row[sys] = { pass, why, steps, final: events };
  }
  out.A.push(row);
}
for (const m of B.MESSAGES) {
  const g = B.GROUPS[m.group], go = B.GROUPS_ORIGINAL[m.group];
  const row = { ...m };
  for (const sys of ["core", "model"]) {
    setOn(sys === "model");
    const ctx = makeContext({ now: B.NOW, events: g.events ?? [], group: "高二（3）班" });
    const v = view(relate(await coreWithModel(m.text, ctx, [], 10000), ctx));
    row[sys] = { ...v, corrected: score(g, v), original: score(go, v) };
  }
  out.B.push(row);
}
writeFileSync(new URL(OUT, import.meta.url), JSON.stringify(out, null, 1));
for (const sys of ["core", "model"]) console.log("4-A", sys, out.A.filter((r) => r[sys].pass).length, "/ 32");
for (const sys of ["core", "model"]) for (const k of ["original", "corrected"]) console.log("4-B rerun", sys, k, out.B.filter((r) => r[sys][k].ok).length, "/ 40");
for (const r of out.A) console.log(r.id, r.core.pass ? "✓" : "✗", r.model.pass ? "✓" : "✗", "| core:", r.core.why, "| model:", r.model.why);
