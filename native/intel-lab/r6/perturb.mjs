// Paired developer diagnostics on authored development groups.
import { readFileSync, writeFileSync } from "node:fs";
import { makeContext } from "../../web/src/intel/context.ts";
import { inspectMessage } from "../../web/src/intel/experiment/inspect.ts";
import { scoreInspection } from "../../web/src/intel/experiment/score.ts";
import { loadCharacter, loadClause } from "./ort.mjs";

const [input, output] = process.argv.slice(2);
const dev = readFileSync(input, "utf8").trim().split("\n").map(JSON.parse)
  .filter((row) => row.split === "dev" && row.source === "hand-v1" && row.style === "punct");
const formatters = {
  "without-terminal": (text) => text,
  typo: (text) => text.replace(/集合|报告|交|展|英语|数学|图书|历史/gu, (token) =>
    ({ 集合: "集和", 报告: "报搞", 交: "缴", 展: "斩", 英语: "英雨", 数学: "数雪", 图书: "图舒", 历史: "历使" })[token]),
  abbreviation: (text) => text.replace(/英语|地理|图书馆|演示文件|学习委员|田径队|班主任/gu, (token) =>
    ({ 英语: "英", 地理: "地", 图书馆: "图书", 演示文件: "PPT", 学习委员: "学委", 田径队: "田队", 班主任: "班导" })[token]),
  colloquial: (text, i) => text + (i ? "哈" : "啊"),
};
function render(row, format, terminal) {
  let text = "";
  const units = row.units.map((unit, index) => {
    if (index) text += "，";
    const s = text.length;
    text += format(row.text.slice(unit.s, unit.e), index);
    return { ...unit, s, e: text.length };
  });
  return { ...row, text: text + (terminal ? "。" : ""), units };
}
const [clause, character] = await Promise.all([loadClause(), loadCharacter()]);
const time = makeContext({ now: "2026-11-29T20:00:00" });
const routes = { core: {}, exp4: { clause }, hybrid: { clause, character, strictExemptions: true } };

function stats(scores) {
  const count = (key) => scores.reduce((s, value) => s + Number(value[key]), 0);
  const { tp, fp, fn } = Object.fromEntries(["tp", "fp", "fn"].map((key) => [key, count(key)]));
  return { n: scores.length, f1: 2 * tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : null, complete: count("complete") };
}

try {
  const results = {};
  for (const [name, variant] of Object.entries(formatters)) {
    const compared = dev.flatMap((row) => {
      const baseline = render(row, (text) => text, true);
      const challenge = render(row, variant, name !== "without-terminal");
      return baseline.text !== challenge.text ? [{ baseline, challenge }] : [];
    });
    results[name] = {};
    for (const [route, options] of Object.entries(routes)) {
      const rows = [];
      for (const { baseline, challenge } of compared) {
        const left = scoreInspection(baseline, await inspectMessage(baseline.text, time, options));
        const right = scoreInspection(challenge, await inspectMessage(challenge.text, time, options));
        rows.push({ id: baseline.id, standard: baseline.text, variant: challenge.text, baseline: left, challenge: right });
      }
      const baseline = stats(rows.map((row) => row.baseline));
      const challenge = stats(rows.map((row) => row.challenge));
      results[name][route] = { baseline, challenge, f1Delta: challenge.f1 === null || baseline.f1 === null ? null : challenge.f1 - baseline.f1, rows };
    }
  }
  writeFileSync(output, JSON.stringify({ split: "developer-regression", results }, null, 2) + "\n");
} finally {
  await Promise.all([clause.sess.release(), character.release()]);
}
