import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { counts, measure } from "../../fusion/metrics.mjs";
import { evidenceForPolarity } from "./polarity-scope.mjs";

const read = path => JSON.parse(gunzipSync(readFileSync(path)));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const best = "Condition-Linker-Merge-Combined";
const policyNames = ["control", "corroborated", "gap-3", "gap-7", "gap-10"];
const policy = {
  control: () => false,
  corroborated: evidence => evidence.corroborated,
  "gap-3": evidence => evidence.corroborated || evidence.gap <= 3,
  "gap-7": evidence => evidence.corroborated || evidence.gap <= 7,
  "gap-10": () => true,
};

function replay(examples, baseline, modes) {
  return examples.map(entry => {
    const {row, outputs} = entry;
    const base = outputs[baseline];
    const review = Boolean(entry.student?.[baseline]?.status.needsHuman ?? entry.needsReview);
    const evidence = base.frames.flatMap((frame, index) => evidenceForPolarity(row.text, index, base, outputs.Claude));
    const views = {Claude: outputs.Claude, control: base};
    const pending = {control: review};
    const routed = {};
    for (const name of modes) {
      const selected = evidence.filter(policy[name]);
      const byIndex = new Set(selected.map(e => e.index));
      const frames = byIndex.size ? base.frames.map((f, index) => byIndex.has(index) ?
        {...f, role: "uncertain", reviewReason: "否定表达作用于这一动作，保留原文核对"} : f) : base.frames;
      views[name] = {...base, name, frames};
      routed[name] = selected;
      pending[name] = review || byIndex.size > 0;
    }
    const measures = Object.fromEntries(Object.entries(views).map(([name, output]) => [name, measure(row, output)]));
    return {id: row.id, group: row.group, row, outputs: views, measures, evidence, routed, pending};
  });
}

function stats(rows, mode) {
  const scores = counts(rows, mode);
  const baseline = rows.filter(row => row.measures.control.value.complete);
  return {complete: scores.complete, strict: scores.labelComplete, task: scores.task, highRisk: rows.filter(
    row => row.measures[mode].value.highRisk > 0).length, invalidEvidence: scores.invalidEvidence,
    needsReview: rows.filter(row => row.pending[mode]).length, altered: rows.filter(row => row.routed[mode]?.length).length,
    retained: [baseline.filter(row => row.measures[mode].value.complete).length, baseline.length],
    droppedTasks: rows.reduce((n, row) => n + Math.max(0, row.measures.control.value.tp - row.measures[mode].value.tp), 0),
    falseSuppression: rows.reduce((n, row) => n + row.measures[mode].value.falseSuppression, 0)};
}

const [phase, first, second, third, fourth, fifth, sixth] = process.argv.slice(2);
if (phase === "calibrate" && second && !third) {
  const capture = read(first);
  const historical = capture.examples.filter(e => ["dev", "holdout"].includes(e.row.split));
  const rows = replay(historical, "Expanded", policyNames.slice(1));
  const metrics = Object.fromEntries(policyNames.map(name => [name, stats(rows, name)]));
  const reference = metrics.control;
  const admissible = policyNames.filter(name => {
    const m = metrics[name];
    return m.droppedTasks === 0 && m.retained[0] === m.retained[1] && m.highRisk <= reference.highRisk &&
      m.invalidEvidence === reference.invalidEvidence;
  });
  admissible.sort((a, b) => metrics[a].highRisk - metrics[b].highRisk || metrics[a].task.fp - metrics[b].task.fp);
  const selected = admissible[0];
  const locked = {selected, metrics, messages: rows.length, data: capture.hash, meta: capture.meta,
    calibrationPredictions: sha(readFileSync(first))};
  writeFileSync(second, JSON.stringify(locked, null, 2) + "\n");
  console.log(JSON.stringify(locked));
} else if (phase === "score" && sixth) {
  const selection = JSON.parse(readFileSync(first));
  const baseline = read(second);
  const fresh = read(third);
  if (!policyNames.includes(selection.selected) || fresh.hash !== fourth ||
      fresh.hash !== "6e07d60fc849b9f672d30c48b828a5a728807b49d4b56b85099c3cb85c2bf3c4" ||
      selection.meta.r9 !== baseline.meta.r9 || selection.meta.clause !== baseline.meta.clause ||
      Object.entries(selection.meta).some(([k, v]) => fresh.meta[k] !== v)) throw Error("Polarity scope lineage mismatch");
  const modes = selection.selected === "control" ? [] : [selection.selected];
  const sets = {
    prospective: replay(fresh.examples, "Expanded", modes),
    main: replay(baseline.examples, best, modes),
    regression: replay(baseline.regression.examples, best, modes),
  };
  const summary = Object.fromEntries(Object.entries(sets).map(([name, rows]) =>
    [name, Object.fromEntries(["control", ...modes].map(mode => [mode, stats(rows, mode)]))]));
  const lineage = {selection: sha(readFileSync(first)), fresh: fresh.hash, main: baseline.hash, models: selection.meta};
  writeFileSync(fifth, gzipSync(JSON.stringify({lineage, selected: selection.selected, summary, sets}) + "\n"));
  writeFileSync(sixth, JSON.stringify({lineage, selected: selection.selected, summary}, null, 2) + "\n");
  console.log(JSON.stringify(summary));
} else {
  throw Error("Usage: evaluate-polarity calibrate OLD_CAPTURE.gz LOCK.json | score LOCK.json MAIN.gz FRESH.gz HASH OUT.gz METRICS.json");
}
