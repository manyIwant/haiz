import { subjectOf } from "../core";
import { inspectMessage, type InspectionOptions } from "../experiment/inspect";
import { decodeFieldStudy, type FieldMeta } from "../fields/decode";
import { changeCue, structural, uncertainty } from "../fusion/adapters";
import type { Output } from "../fusion/types";
import { scoreTarget } from "../relation";
import type { SpanModel } from "../continuation/encode";
import type { SourceTrust } from "../structure/decode";
import type { ChangeProposal, Context, Field, ItemKind, KnownEvent, Span } from "../types";

export type Role = "teacher" | "representative" | "monitor" | "peer";
export type RoleAssignment = { role: Role; subject?: string; audience?: string };
export type SenderContext =
  | { state: "unknown"; hint?: Role }
  | { state: "confirmed"; assignment: RoleAssignment };
export type SenderInterpretation = {
  source: "formal" | "relay" | "peer" | "unknown" | "rumor";
  tasks: { span: Span; subject?: Field<string>; audience?: Field<string> }[];
  changes: { span: Span; state: "review" | "blocked" | "uncertain"; target?: string; reason: string }[];
};

export function nicknameHint(label: string): Role | undefined {
  const value = label.trim();
  if (value.endsWith("课代表")) return "representative";
  if (value.endsWith("老师")) return "teacher";
  if (value.endsWith("班长")) return "monitor";
}

export function classifySource(text: string, sender: SenderContext): SenderInterpretation["source"] {
  if (uncertainty.test(text)) return "rumor";
  if (sender.state !== "confirmed") return "unknown";
  switch (sender.assignment.role) {
    case "teacher": return "formal";
    case "peer": return "peer";
    default: return "relay";
  }
}

const inferred = (value: string): Field<string> => ({ value, origin: "inferred", note: "本地已确认发信人上下文" });
const academic = /作业|补交|练习|草图|试卷|课本|试题|预习|默写|抄写|订正/;
const scoped = /同学|小组|第[一二三四五六七八九十\d]+组|全班|住校|走读|参加|没参加|仅|只限/;
type CandidateView = { span: Span; kind?: ItemKind; subject?: Field<string>; audience?: Field<string> };

export function taskViews(text: string, items: CandidateView[], ctx: Context, sender: SenderContext) {
  const identity = sender.state === "confirmed" && ["teacher", "representative"].includes(sender.assignment.role)
    ? sender.assignment : undefined;
  const canUseContext = items.length === 1 && !uncertainty.test(text);
  return items.map(({span, subject, audience, kind}) => {
    const explicit = subjectOf(span.text, ctx);
    const literal = explicit && { value: explicit.value, origin: explicit.origin, evidence: {
      text: span.text.slice(explicit.at, explicit.at + explicit.len), s: span.s + explicit.at, e: span.s + explicit.at + explicit.len,
    }};
    const allow = identity && canUseContext && (kind === "homework" || (kind === "deadline" || kind === "notice") && academic.test(span.text));
    return {
      span,
      subject: subject ?? literal ?? (allow && identity.subject && !subjectOf(text, ctx) ? inferred(identity.subject) : undefined),
      audience: audience ?? (allow && identity.audience && !scoped.test(text) ? inferred(identity.audience) : undefined),
    };
  });
}

function matchesSubject(subject: string, event: KnownEvent) {
  return event.subject === subject || (!event.subject && event.title.includes(subject));
}

export function reviewChange(span: Span, proposal: ChangeProposal | undefined, ctx: Context, sender: SenderContext,
    source: SenderInterpretation["source"]): SenderInterpretation["changes"][number] {
  if (source !== "formal" || sender.state !== "confirmed") return { span, state: "blocked", reason: "来源未达到变更审核条件" };
  if (!proposal || !changeCue.test(span.text) || !ctx.group) return { span, state: "uncertain", reason: "变更原文、关系或群范围不足" };
  const explicit = proposal.target.subject ?? subjectOf(span.text, ctx)?.value;
  const confirmed = sender.assignment.subject;
  if (explicit && confirmed && explicit !== confirmed) return { span, state: "uncertain", reason: "正文科目与已确认任教学科冲突" };
  const chosen = explicit ?? confirmed;
  const eligible = ctx.events.filter(e => e.group === ctx.group && !e.done && e.status !== "cancelled"
      && e.status !== "done" && (!chosen || matchesSubject(chosen, e)));
  const candidates = eligible.map(event => ({ event, ...scoreTarget(proposal, event, ctx) }))
    .sort((a,b) => b.score - a.score);
  const [first, second] = candidates;
  if (!first || first.score < 3 || second && first.score - second.score < 2) {
    return { span, state: "uncertain", reason: "没有唯一且有正文支持的同群事项" };
  }
  return { span, state: "review", target: first.event.id, reason: "同群历史与正文吻合，等待人工确认" };
}

export async function inspectSenderCore(text: string, ctx: Context, sender: SenderContext, options: InspectionOptions = {}) {
  const inspection = await inspectMessage(text, ctx, options);
  const source = classifySource(text, sender);
  const actual = inspection.result;
  // Map through the existing de-normalization to keep offsets anchored in the input.
  const original = (span: Span) => inspection.evidence.find(e => e.normalized.s === span.s && e.normalized.e === span.e)?.original;
  const nativeItems = actual.items.flatMap(({span, kind, subject, audience}) => {
    const itemSpan = original(span);
    if (!itemSpan) return [];
    const convert = (v?: Field<string>) => v && {...v, evidence: v.evidence && (original(v.evidence) ?? undefined)};
    return [{span: itemSpan, kind, subject: convert(subject), audience: convert(audience)}];
  });
  const changes = actual.changes.filter(c => ["cancel", "retract", "reschedule"].includes(c.op));
  const enriched: SenderInterpretation = {
    source,
    tasks: taskViews(text, nativeItems, ctx, sender),
    changes: changes.flatMap(c => {
      const span = original(c.span);
      return span ? [reviewChange(span, c, ctx, sender, source)] : [];
    }),
  };
  return { inspection, enriched, proposals: changes.map(c => ({proposal: c, original: original(c.span)})) };
}

export async function inspectSenderRbt3(text: string, ctx: Context, sender: SenderContext, model: SpanModel,
  meta: FieldMeta | null, core: Pick<Awaited<ReturnType<typeof inspectSenderCore>>, "proposals">) {
  const source = classifySource(text, sender);
  const trust: SourceTrust = source === "formal" ? "official" : source === "rumor" || source === "peer" ? "peer" : "unknown";
  const start = performance.now();
  const modelResult = await decodeFieldStudy(text, ctx, model, meta, { source: trust });
  const output: Output = structural("RBT3", modelResult.frames, ctx, performance.now() - start);
  const enriched: SenderInterpretation = {
    source,
    tasks: taskViews(text, output.frames.filter(f => f.role === "task").map(f => {
      const a = f.fields.find(a => a.type === "audience");
      return {span: f.span, kind: f.kind, audience: a && {value: a.text, evidence: a, origin: "explicit"}};
    }), ctx, sender),
    changes: output.frames.filter(f => f.role === "cancel" || f.role === "reschedule").map(f => {
      const matches = core.proposals.filter(p => {
        if (!p.original) return false;
        const overlap = Math.min(f.span.e, p.original.e) - Math.max(f.span.s, p.original.s);
        const consistent = (p.proposal.op === "retract" ? "cancel" : p.proposal.op) === f.role;
        return consistent && overlap >= 0.5 * Math.max(f.span.e - f.span.s, p.original.e - p.original.s);
      });
      return reviewChange(f.span, matches.length === 1 ? matches[0].proposal : undefined, ctx, sender, source);
    }),
  };
  return { output, enriched, rawFields: modelResult.rawFields };
}
