import type { ChangeOp, ItemKind, KnownEvent, Span } from "../types";
import type { Inspection } from "./inspect";

export type Unit = {
  s: number; e: number;
  role: "item" | "attach" | "none" | ChangeOp;
  kind?: ItemKind;
  timeStart?: string | null;
  fields?: { label: string; text: string }[];
  target?: string;
};
export type AnnotatedMessage = {
  id: string; group: string; text: string; units: Unit[];
  events?: KnownEvent[];
  split?: string; style?: string; difficulty?: string;
};

const overlap = (a: { s: number; e: number }, b: { s: number; e: number }) =>
  Math.max(0, Math.min(a.e, b.e) - Math.max(a.s, b.s));

// Both arrays are ordered. Consume each gold and predicted offset at most once.
export function matchStarts(gold: number[], predicted: number[], tolerance = 0) {
  let i = 0, j = 0, tp = 0;
  while (i < gold.length && j < predicted.length) {
    const delta = predicted[j] - gold[i];
    if (Math.abs(delta) <= tolerance) { tp++; i++; j++; }
    else if (delta < 0) j++;
    else i++;
  }
  return { tp, fp: predicted.length - tp, fn: gold.length - tp };
}

export function scoreInspection(row: AnnotatedMessage, inspection: Inspection) {
  const gold = row.units.filter((u) => u.role === "item");
  const goldStarts = row.units.slice(1).map((u) => u.s);
  const predictedStarts = inspection.selected.slice(1).map((u) => u.original?.s ?? u.s);
  const boundary = matchStarts(goldStarts, predictedStarts);
  const tolerant = matchStarts(goldStarts, predictedStarts, 1);
  const { items, changes } = inspection.result;
  const hits = new Map<Unit, typeof items[number]>();
  const unmatched: Span[] = [];
  let attachedExtra = 0, merged = 0, kindOk = 0, kindN = 0;
  let timeN = 0, timeOk = 0, fieldN = 0, fieldOk = 0, mixed = 0;
  const attachmentPromotions = new Set<Unit>();
  function raw(span: Span) {
    return inspection.evidence.find((e) => e.normalized === span)?.original ?? span;
  }
  for (const item of items) {
    const span = raw(item.span);
    const candidates = gold.filter((u) => overlap(u, span) >= Math.min(2, u.e-u.s));
    const details = row.units.filter((u) => u.role === "attach" && overlap(u, span) >= Math.min(2, u.e-u.s));
    if (candidates.length > 1) merged++;
    if (!candidates.length) {
      if (details.length) attachedExtra++;
      for (const detail of details) attachmentPromotions.add(detail);
    }
    if (row.units.some((u) => u.role !== "item" && u.role !== "attach" && overlap(u, span) >= Math.min(2, u.e-u.s))) mixed++;
    const match = candidates.length === 1 && !hits.has(candidates[0]) ? candidates[0] : undefined;
    if (match) hits.set(match, item);
    else unmatched.push(span);
  }
  for (const unit of gold) {
    const item = hits.get(unit);
    if (unit.kind && item) { kindN++; if (item.kind === unit.kind) kindOk++; }
    if (unit.timeStart !== undefined) {
      timeN++;
      if (item && (item.when?.value.start ?? null) === unit.timeStart) timeOk++;
    }
    for (const field of unit.fields ?? []) {
      fieldN++;
      if (item && inspection.evidence.some((e) => e.valid && e.owner === item.id && e.label === field.label && e.original?.text === field.text)) fieldOk++;
    }
  }
  const changeGold = row.units.filter((u) => ["amend", "cancel", "reschedule", "retract"].includes(u.role));
  const exemptGold = row.units.filter((u) => u.role === "exempt");
  const changeHits = new Set<string>();
  let targetN = 0, targetOk = 0;
  for (const unit of changeGold) {
    const match = changes.find((c) => c.op === unit.role && !changeHits.has(c.id) && overlap(unit, raw(c.span)) > 0);
    if (match) changeHits.add(match.id);
    if (unit.target) {
      targetN++;
      if (match?.match?.eventId === unit.target) targetOk++;
    }
  }
  const exemptions = [
    ...changes.filter((c) => c.op === "exempt").map((c) => c.span),
    ...items.flatMap((i) => i.exceptions.flatMap((f) => f.evidence ? [f.evidence] : [])),
  ];
  const usedExemptions = new Set<number>();
  for (const unit of exemptGold) {
    const i = exemptions.findIndex((span, k) => !usedExemptions.has(k) && overlap(unit, raw(span)) > 0);
    if (i >= 0) usedExemptions.add(i);
  }
  const extraChange = changes.filter((c) => c.op !== "exempt" && !changeHits.has(c.id)).length + exemptions.length - usedExemptions.size;
  const invalidEvidence = inspection.evidence.filter((e) => !e.valid || !e.original).length;
  const evidenceLessTime = [...items.map((i) => i.when), ...changes.map((c) => c.newWhen)].filter((f) => f?.value.start && !f.evidence).length;
  const guarded = gold.length === 0 && changeGold.length === 0 && exemptGold.length === 0 && row.units.every((u) => u.role === "none");
  const falseChatter = guarded && (items.length > 0 || changes.length > 0);
  const missing = gold.filter((u) => !hits.has(u));
  const taskExact = !missing.length && !unmatched.length && !mixed;
  const highRisk = extraChange + (falseChatter ? 1 : 0) + exemptGold.filter((u) => items.some((i) => overlap(u, raw(i.span)) > 0)).length;
  const errors = [
    ...((boundary.fp || boundary.fn) ? ["语义边界"] : []),
    ...((!taskExact && !boundary.fp && !boundary.fn) ? ["角色或 Core 事项规则"] : []),
    ...((mixed || attachedExtra) ? ["作用范围或附加要求"] : []),
    ...(kindOk < kindN ? ["事项类型"] : []),
    ...(timeOk < timeN ? ["时间解析"] : []),
    ...(fieldOk < fieldN || invalidEvidence ? ["字段证据"] : []),
    ...(changeHits.size < changeGold.length || extraChange ? ["变更规则"] : []),
    ...(targetOk < targetN ? ["历史关联"] : []),
    ...(usedExemptions.size < exemptGold.length ? ["否定或豁免"] : []),
    ...(inspection.fallback ? ["推理降级"] : []),
  ];
  return {
    boundary, tolerant, tp: hits.size, fp: items.length - hits.size, fn: missing.length,
    taskExact, complete: taskExact && kindOk === kindN && timeOk === timeN && fieldOk === fieldN
      && changeHits.size === changeGold.length && targetOk === targetN && usedExemptions.size === exemptGold.length
      && !extraChange && !invalidEvidence && !evidenceLessTime && !inspection.fallback,
    multi: gold.length > 1, kindOk, kindN, attachedExtra, attachmentGold: row.units.filter((u) => u.role === "attach").length,
    attachmentPromotions: attachmentPromotions.size, merged, mixed,
    timeOk, timeN, fieldOk, fieldN, exemptOk: usedExemptions.size, exemptN: exemptGold.length,
    changeOk: changeHits.size, changeN: changeGold.length, targetOk, targetN, extraChange,
    guarded, falseChatter, invalidEvidence, evidenceN: inspection.evidence.length, evidenceLessTime, highRisk,
    errors, missing: missing.map((u) => row.text.slice(u.s, u.e)), unmatched,
  };
}
