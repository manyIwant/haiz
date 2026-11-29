/**
 * 校验器 · the gate every model result passes before the student sees it. A language model (or
 * any provider) only proposes; this keeps what the message actually supports.
 *  - an "explicit" field must quote words that are in the message; otherwise it is dropped
 *    (a time, place or recipient with no words behind it is exactly the made-up kind)
 *  - a step the model calls the notice's own must quote the notice; otherwise it becomes HAIZ's
 *    suggestion
 *  - a time must be readable from its quote by the Core time parser; Core's reading wins
 *  - only whitelisted fields of the right type survive; text is length-limited; a change may only
 *    point at an event id from the list it was given. Instructions inside a notice do nothing:
 *    there is no field that can carry an action.
 */
import { readTime } from "./time";
import type { Candidate, ChangeOp, ChangeProposal, Context, Field, ItemKind, Span, Step, Understanding } from "./types";

const KINDS: ItemKind[] = ["homework", "exam", "event", "deadline", "bring", "notice"];
const OPS: ChangeOp[] = ["reschedule", "cancel", "retract", "amend", "exempt"];
const str = (v: unknown, n = 60) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "");

function locate(text: string, quote: string): Span | null {
  const q = quote.trim();
  if (!q) return null;
  const i = text.indexOf(q);
  if (i >= 0) return { s: i, e: i + q.length, text: q };
  // tolerate the model dropping punctuation / spaces
  const strip = (x: string) => x.replace(/[\s，,。.！!？?；;：:、"'“”‘’（）()]/g, "");
  const sq = strip(q);
  if (sq.length < 2) return null;
  const map: number[] = [];
  let st = "";
  for (let k = 0; k < text.length; k++) { const ch = text[k]; if (strip(ch)) { map.push(k); st += ch; } }
  const j = st.indexOf(sq);
  return j >= 0 ? { s: map[j], e: map[j + sq.length - 1] + 1, text: text.slice(map[j], map[j + sq.length - 1] + 1) } : null;
}

function textField(text: string, raw: any, why: string, rejected: string[]): Field<string> | undefined {
  if (raw == null) return undefined;
  const value = str(typeof raw === "object" ? raw.value : raw, 40);
  if (!value) return undefined;
  const quote = str(typeof raw === "object" ? (raw.quote ?? raw.evidence ?? value) : value, 80);
  const span = locate(text, quote) ?? locate(text, value);
  if (!span) { rejected.push(`${why}「${value}」在原文中找不到依据，已移除`); return undefined; }
  return { value, origin: "explicit", evidence: span };
}

export function validateModelOutput(text: string, raw: unknown, ctx: Context, eventIds: string[]): { items: Candidate[]; changes: ChangeProposal[]; rejected: string[] } {
  const rejected: string[] = [];
  const o = (raw && typeof raw === "object" ? raw : {}) as any;
  const items: Candidate[] = [];
  const list = Array.isArray(o.items) ? o.items.slice(0, 12) : [];
  let n = 0;
  for (const r of list) {
    if (!r || typeof r !== "object") continue;
    const title = str(r.title ?? r.task ?? r.事项, 40);
    const quote = str(r.quote ?? r.source ?? title, 200);
    const span = locate(text, quote) ?? locate(text, title);
    if (!title || !span) { rejected.push(`事项「${title || "?"}」没有对应原文，已移除`); continue; }
    const kind: ItemKind = KINDS.includes(r.kind) ? r.kind : "notice";
    let when: Field<any> | undefined;
    if (r.time != null && r.time !== "" && r.time !== "null") {
      const tq = str(typeof r.time === "object" ? (r.time.quote ?? r.time.value) : r.time, 40);
      const ts = locate(text, tq);
      const th = ts ? readTime(ts.text, ctx) : null;
      if (ts && th) when = { ...th.field, evidence: ts };
      else rejected.push(`时间「${tq}」${ts ? "无法从原文读出" : "原文没有"}，按待确认处理`);
    }
    const steps: Step[] = [];
    for (const s of Array.isArray(r.steps) ? r.steps.slice(0, 8) : []) {
      const st = str(typeof s === "object" ? s.text : s, 40);
      if (!st) continue;
      const claimed = typeof s === "object" && (s.origin === "notice" || s.from === "notice");
      const ev = claimed ? (locate(text, str(s.quote ?? st, 80)) ?? locate(text, st)) : null;
      if (claimed && !ev) rejected.push(`步骤「${st}」不是原文要求，改为 HAIZ 建议`);
      steps.push({ id: `vs${n}-${steps.length}`, text: st, origin: ev ? "notice" : "haiz", evidence: ev ?? undefined });
    }
    const item: Candidate = {
      id: `vm${n++}`, kind, title, span,
      subject: textField(text, r.subject, "科目", rejected),
      when, place: textField(text, r.place, "地点", rejected), recipient: textField(text, r.recipient ?? r.to, "交给", rejected),
      audience: textField(text, r.audience, "适用对象", rejected), scope: textField(text, r.scope, "范围", rejected),
      materials: (Array.isArray(r.materials) ? r.materials : []).map((m: any) => textField(text, m, "携带", rejected)).filter(Boolean) as Field<string>[],
      requirements: (Array.isArray(r.requirements) ? r.requirements : []).map((m: any) => textField(text, m, "要求", rejected)).filter(Boolean) as Field<string>[],
      exceptions: [], steps, missing: [], confidence: 0.6,
    };
    if (item.subject && !/^(语文|数学|英语|物理|化学|生物|历史|地理|政治|道法|信息技术|通用技术|体育|音乐|美术|心理)$/.test(item.subject.value)) {
      // keep the subject only when it is a subject
      const m = /(语文|数学|英语|物理|化学|生物|历史|地理|政治|道法|体育|音乐|美术)/.exec(item.subject.value);
      item.subject = m ? { ...item.subject, value: m[1] } : undefined;
    }
    if (!item.when) item.missing.push("when");
    if ((kind === "event" || kind === "exam") && !item.place) item.missing.push("place");
    items.push(item);
  }
  const changes: ChangeProposal[] = [];
  for (const r of Array.isArray(o.changes) ? o.changes.slice(0, 6) : []) {
    if (!r || !OPS.includes(r.op)) continue;
    const span = locate(text, str(r.quote ?? "", 200));
    if (!span) { rejected.push(`变更「${str(r.op)}」没有对应原文，已移除`); continue; }
    const ch: ChangeProposal = { id: `vc${changes.length}`, op: r.op, target: { subject: str(r.target?.subject, 8) || undefined, keywords: (Array.isArray(r.target?.keywords) ? r.target.keywords : []).map((k: unknown) => str(k, 8)).filter(Boolean).slice(0, 4), oldWhen: null, explicitPast: true }, span, requiresConfirm: true };
    if (r.newTime) { const ts = locate(text, str(r.newTime, 40)); const th = ts ? readTime(ts.text, ctx) : null; if (th && ts) ch.newWhen = { ...th.field, evidence: ts }; }
    if (typeof r.eventId === "string") {
      if (eventIds.includes(r.eventId)) ch.match = { eventId: r.eventId, score: 3, why: ["语言模型的关联建议"] };
      else rejected.push(`关联的事项 ${str(r.eventId, 20)} 不在候选列表中，已忽略`);
    }
    changes.push(ch);
  }
  return { items, changes, rejected };
}

/** re-check a Core / Lite result too: evidence spans must still be inside the text */
export function checkSpans(u: Understanding): string[] {
  const bad: string[] = [];
  const chk = (f: Field<unknown> | undefined, name: string) => { if (f?.origin === "explicit" && f.evidence && u.text.slice(f.evidence.s, f.evidence.e) !== f.evidence.text) bad.push(name); };
  for (const i of u.items) { chk(i.when, "when"); chk(i.place, "place"); chk(i.subject, "subject"); chk(i.recipient, "recipient"); chk(i.audience, "audience"); }
  return bad;
}
