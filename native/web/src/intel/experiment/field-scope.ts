import { cleanWithOffsets } from "./evidence";
import type { Inspection } from "./inspect";
import type { Candidate, Field, Span } from "../types";

const MATERIAL = /^(?:语文|数学|英语|物理|化学|生物|地理|历史|政治|美术)?(?:练习册|报纸|图册|课本|笔记本|讲义|试卷|资料夹|画夹|计算器|直尺|量角器)$/;
const BRING = /^(?:请|记得|别忘)?(?:带好|带上|带|携带)/;
const REQUIREMENT = /^(?:(?:每组|每人|每班|各组)[一二三四五六七八九十\d]+份|封面(?:须|需)?(?:写|标注|注明)(?:上|全)?[一-龥A-Za-z0-9]{1,12}|附(?:上)?(?:资料来源|参考资料|引用来源|参考文献))$/;
const SUBMIT = /(?:交|提交|发给|上传)/;
const LIST_GAP = /^[ \t，,、]*$/;

function partIndex(item: Candidate, inspection: Inspection) {
  return inspection.selected.findIndex((part) => part.s === item.span.s);
}

/** A fixed, opt-in check on two narrow dependency patterns, built after the R6 holdout. */
export function addFieldScope(inspection: Inspection): Inspection {
  const source = cleanWithOffsets(inspection.raw);
  const evidence = [...inspection.evidence];
  const items = [...inspection.result.items];
  function addEvidence(owner: string, label: string, span: Span) {
    if (inspection.result.text.slice(span.s, span.e) !== span.text) return false;
    const original = source.original(span.s, span.e);
    if (!original) return false;
    evidence.push({ owner, label, normalized: span, original, valid: true });
    return true;
  }
  for (const [i, item] of items.entries()) {
    const part = partIndex(item, inspection);
    if (part < 0) continue;
    const previous = items[i - 1];
    const clause = inspection.selected[part];
    const prevClause = inspection.selected[part - 1];
    const time = previous?.when;
    if (previous?.kind === "bring" && time?.evidence && !item.when && prevClause?.s === previous.span.s
        && prevClause.sent === clause.sent && LIST_GAP.test(source.text.slice(prevClause.e, clause.s))
        && MATERIAL.test(item.span.text)
        && BRING.test(prevClause.text.replace(time.evidence.text, "").trim())
        && addEvidence(item.id, "时间", time.evidence)) {
      addEvidence(item.id, "携带", item.span);
      items[i] = { ...item, title: "带" + item.span.text, kind: "bring",
        when: { ...time, note: "同一携带清单，继承前项时间" },
        materials: [{ value: item.span.text, origin: "explicit", evidence: item.span }],
        missing: item.missing.filter((field) => field !== "when"),
      };
    }
    if (!SUBMIT.test(clause.text)) continue;
    const requirements: Field<string>[] = [...items[i].requirements];
    for (const detail of inspection.selected.slice(part + 1)) {
      if (detail.sent !== clause.sent || !REQUIREMENT.test(detail.text)) break;
      if (items.some((other) => other.span.s === detail.s)
          || inspection.result.changes.some((change) => change.span.s <= detail.s && detail.s < change.span.e)) break;
      if (requirements.some((req) => req.evidence?.s === detail.s)) continue;
      const span = { s: detail.s, e: detail.e, text: detail.text };
      if (addEvidence(item.id, "要求", span)) requirements.push({ value: span.text, evidence: span, origin: "explicit" });
    }
    items[i] = { ...items[i], requirements };
  }
  return { ...inspection, evidence, result: { ...inspection.result, items } };
}
