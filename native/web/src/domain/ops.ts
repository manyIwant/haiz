/**
 * Pure operations on 事项. No I/O: the store applies them in one state update, the repository
 * persists that update in one transaction. Every operation that changes an item appends a history
 * entry; replaying an operation with the same id is a no-op (idempotent, ready for a sync log).
 */
import type { Candidate, ChangeProposal } from "../intel/types";
import { fmtTime } from "../intel/time";
import type { CampusItem, HistoryEntry, HistoryOp, RawMessage } from "./model";

let seq = 0;
export const newId = (p: string) => `${p}-${Date.now().toString(36)}${(seq++ % 1296).toString(36).padStart(2, "0")}${Math.random().toString(36).slice(2, 5)}`;
const hist = (op: HistoryOp, by: HistoryEntry["by"], note: string, extra: Partial<HistoryEntry> = {}): HistoryEntry => ({ id: newId("h"), at: Date.now(), op, by, note, ...extra });

export function fromCandidate(c: Candidate, raw: RawMessage, edit: Partial<CampusItem> = {}): CampusItem {
  const now = Date.now();
  const it: CampusItem = {
    id: newId("it"), kind: c.kind, title: c.title, subject: c.subject?.value, when: c.when?.value ?? null, place: c.place?.value,
    recipient: c.recipient?.value, audience: c.audience?.value, appliesToMe: c.appliesToMe ?? null, scope: c.scope?.value,
    materials: c.materials.map((m) => m.value), requirements: c.requirements.map((r) => r.value), steps: c.steps.map((s) => ({ ...s })),
    why: c.span.text, status: "active",
    origin: { when: c.when?.origin, place: c.place?.origin, recipient: c.recipient?.origin, audience: c.audience?.origin, subject: c.subject?.origin, scope: c.scope?.origin, title: "explicit" },
    sources: [{ rawId: raw.id, quote: c.span.text, at: raw.receivedAt, source: raw.source, group: raw.group }],
    history: [hist("created", raw.source === "manual" ? "me" : raw.source === "class" ? "class" : "notice", raw.source === "manual" ? "自己添加" : `来自${raw.group ? "「" + raw.group + "」" : "收件"}`, { rawId: raw.id })],
    createdAt: now, updatedAt: now, version: 1,
  };
  for (const [k, v] of Object.entries(edit)) if (v !== undefined) { (it as any)[k] = v; if (k in it.origin || ["when", "place", "title", "subject"].includes(k)) (it.origin as any)[k] = "user"; }
  return it;
}

export function manual(title: string, o: Partial<CampusItem> = {}): CampusItem {
  const now = Date.now();
  return { id: newId("it"), kind: "homework", title, materials: [], requirements: [], steps: [], status: "active", origin: { title: "user", when: o.when ? "user" : undefined }, sources: [], history: [hist("created", "me", "自己添加")], createdAt: now, updatedAt: now, version: 1, ...o };
}

function bump(it: CampusItem, patch: Partial<CampusItem>, h: HistoryEntry): CampusItem {
  if (it.history.some((x) => x.id === h.id)) return it; // idempotent
  return { ...it, ...patch, history: [...it.history, h], updatedAt: Date.now(), version: it.version + 1 };
}

/** apply a confirmed change proposal; returns the new item (the caller saves both) */
export function applyChange(it: CampusItem, ch: ChangeProposal, raw: RawMessage, opId = ch.id): CampusItem {
  const by: HistoryEntry["by"] = raw.source === "class" ? "class" : "notice";
  const src = { rawId: raw.id, quote: ch.span.text, at: raw.receivedAt, source: raw.source, group: raw.group };
  const base = { sources: [...it.sources, src] };
  switch (ch.op) {
    case "reschedule": {
      const next = ch.newWhen?.value ? { ...ch.newWhen.value, deadline: it.when?.deadline ?? ch.newWhen.value.deadline } : it.when;
      // keep the old time of day when the change names only a day: marked as HAIZ's inference
      if (next && it.when?.start && ch.newWhen?.value.precision === "day" && it.when.precision === "minute") next.start = next.start!.slice(0, 11) + it.when.start.slice(11), next.precision = "minute";
      return bump(it, { ...base, when: next, origin: { ...it.origin, when: ch.newWhen ? ch.newWhen.origin : it.origin.when } }, { ...hist("reschedule", by, `${fmtTime(it.when)} → ${fmtTime(next)}`, { rawId: raw.id, before: { when: it.when }, after: { when: next } }), id: opId });
    }
    case "cancel": return bump(it, { ...base, status: "cancelled" }, { ...hist("cancel", by, ch.span.text, { rawId: raw.id }), id: opId });
    case "retract": return bump(it, { ...base, status: "cancelled" }, { ...hist("retract", by, `撤回：${ch.span.text}`, { rawId: raw.id }), id: opId });
    case "amend": return bump(it, { ...base, requirements: [...it.requirements, ch.amend?.value ?? ch.span.text] }, { ...hist("amend", by, ch.amend?.value ?? ch.span.text, { rawId: raw.id }), id: opId });
    case "exempt": return bump(it, { ...base, requirements: [...it.requirements, ch.amend?.value ?? ch.span.text] }, { ...hist("exempt", by, ch.amend?.value ?? ch.span.text, { rawId: raw.id }), id: opId });
  }
}

export const complete = (it: CampusItem, done: boolean): CampusItem => bump(it, { status: done ? "done" : "active", doneAt: done ? Date.now() : undefined }, hist(done ? "done" : "reopen", "me", done ? "完成" : "重新打开"));
export const cancel = (it: CampusItem): CampusItem => bump(it, { status: "cancelled" }, hist("cancel", "me", "我取消了"));
export const archive = (it: CampusItem): CampusItem => bump(it, { status: "archived" }, hist("archive", "haiz", "已完成并归档"));
export function edit(it: CampusItem, patch: Partial<CampusItem>, note = "我修改了"): CampusItem {
  const origin = { ...it.origin };
  for (const k of Object.keys(patch)) if (["when", "place", "recipient", "audience", "subject", "scope", "title"].includes(k)) (origin as any)[k] = "user";
  const before: Partial<CampusItem> = {};
  for (const k of Object.keys(patch)) (before as any)[k] = (it as any)[k];
  return bump(it, { ...patch, origin }, hist(patch.when !== undefined && Object.keys(patch).length === 1 ? "postpone" : "edit", "me", note, { before, after: patch }));
}
export function toggleStep(it: CampusItem, stepId: string): CampusItem {
  return { ...it, steps: it.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)), updatedAt: Date.now() };
}
export function addStep(it: CampusItem, text: string): CampusItem {
  return bump(it, { steps: [...it.steps, { id: newId("st"), text, origin: "me" }] }, hist("step", "me", `加了一步：${text}`));
}
/** HAIZ suggestions can be dropped without a trace in the notice's own steps */
export const dropStep = (it: CampusItem, stepId: string): CampusItem => ({ ...it, steps: it.steps.filter((s) => s.id !== stepId || s.origin === "notice"), updatedAt: Date.now() });

/** done for a while → archived (a quiet sweep, no notification) */
export function sweepArchive(items: CampusItem[], now = Date.now(), days = 3): CampusItem[] {
  return items.map((i) => (i.status === "done" && i.doneAt && now - i.doneAt > days * 864e5 ? archive(i) : i));
}

/** items finished on the calendar day of `n` */
export function doneToday(items: CampusItem[], n: Date) {
  const d0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  return items.filter((i) => (i.status === "done" || i.status === "archived") && i.doneAt && i.doneAt >= d0 && i.doneAt < d0 + 864e5).length;
}
