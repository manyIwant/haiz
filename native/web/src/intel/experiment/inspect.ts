import { bertTokens } from "../clause-encode";
import { guessBoundaryFrom, guessClausesFrom, type ClauseInputs } from "../clause";
import { clauses, ML_T, understandCore, type SplitMode } from "../core";
import { coreWithModel, type ClauseGuesser, type ClauseTrace } from "../engine";
import { makeContext } from "../context";
import { relate } from "../relation";
import type { Candidate, ChangeProposal, Context, KnownEvent, Span, Step } from "../types";
import { noAdvice, predictCharacters, type CharacterMeta, type CharacterRun } from "./characters";
import { cleanWithOffsets } from "./evidence";

export type CharacterModel = { meta: CharacterMeta; run: CharacterRun };
export type InspectionOptions = {
  mode?: SplitMode;
  clause?: ClauseInputs;
  character?: CharacterModel;
  characterHeads?: boolean;
  strictExemptions?: boolean;
  timeoutMs?: number;
};

function extractEvidence(items: Candidate[], changes: ChangeProposal[], unresolved: { span: Span }[]) {
  const fields: { label: string; span: Span; owner?: string }[] = [];
  let owner: string | undefined;
  function collect(label: string, values: (Span | { evidence?: Span } | Step | undefined)[]) {
    for (const value of values) {
      if (!value) continue;
      const span = "s" in value ? value : value.evidence;
      if (span) fields.push({ label, span, owner });
    }
  }
  for (const item of items) {
    owner = item.id;
    collect("事项", [item.span]);
    collect("时间", [item.when]);
    collect("科目", [item.subject]);
    collect("地点", [item.place]);
    collect("接收人", [item.recipient]);
    collect("对象", [item.audience]);
    collect("范围", [item.scope]);
    collect("携带", item.materials);
    collect("要求", item.requirements);
    collect("豁免", item.exceptions);
    collect("步骤", item.steps);
  }
  for (const change of changes) {
    owner = change.id;
    collect("变更", [change.span]);
    collect("变更时间", [change.newWhen]);
    collect("变更对象", [change.audience]);
    collect("补充", [change.amend]);
  }
  owner = undefined;
  collect("待确认", unresolved.map((x) => x.span));
  return fields;
}

export async function inspectMessage(raw: string, ctx: Context, options: InspectionOptions = {}) {
  const t0 = performance.now();
  const source = cleanWithOffsets(raw);
  const mode = options.mode ?? "joint";
  const rules = clauses(source.text);
  let trace: ClauseTrace = { rules, selected: rules, split: ML_T.split, merge: ML_T.merge };
  let chars: Awaited<ReturnType<typeof predictCharacters>> | undefined;
  const why: string[] = [];
  const character = options.character;
  const clause = options.clause;
  const opts = { strictExemptions: options.strictExemptions };
  let guesser: ClauseGuesser | undefined;
  if (character || clause) {
    const t = clause?.meta.t;
    guesser = {
      id: [character?.meta.name, clause?.meta.name].filter(Boolean).join(" + "),
      enabled: () => true,
      thresholds: () => ({
        ...(options.characterHeads ? { kind: 0.8, op: 1.1 } : {}),
        ...t,
        split: character?.meta.threshold ?? clause?.meta.tBoundary ?? ML_T.split,
        merge: character?.meta.merge ?? ML_T.merge,
      }),
      boundary: character
        ? async (text) => (chars = await predictCharacters(text, character.meta, character.run)).boundary
        : clause ? (text) => guessBoundaryFrom(clause, text) : undefined,
      guess: (pairs, parts) =>
        clause && !options.characterHeads ? guessClausesFrom(clause, pairs)
          : Promise.resolve(pairs.map((_p, i) => options.characterHeads ? chars?.roles.get(parts![i].s) ?? noAdvice() : noAdvice())),
    };
  }
  const result = relate(guesser
    ? await coreWithModel(raw, ctx, why, options.timeoutMs ?? 1500, { ...opts, guesser, splitMode: mode, trace: (value) => { trace = value; } })
    : understandCore(raw, ctx, undefined, opts), ctx);
  const { selected, probabilities } = trace;
  return {
    raw, result, why, ms: performance.now() - t0, fallback: trace.fallback,
    rules: rules.map((part) => ({ ...part, original: source.original(part.s, part.e) })),
    selected: selected.map((part, i) => ({
      ...part, original: source.original(part.s, part.e), score: probabilities?.[part.s], advice: trace.guesses?.[i],
      characterAdvice: chars?.roles.get(part.s),
    })),
    boundary: probabilities ? Array.from(probabilities, (p) => Number.isFinite(p) ? p : null) : [],
    thresholds: { split: trace.split, merge: trace.merge },
    tokens: chars?.tokens ?? (clause ? bertTokens(clause.tok, source.text).map((t) => ({ ...t, char: source.text.slice(t.s, t.e) })) : []),
    windows: chars?.windows,
    evidence: extractEvidence(result.items, result.changes, result.unresolved).map(({ label, span, owner }) => ({
      label, owner, normalized: span, original: source.original(span.s, span.e), valid: source.text.slice(span.s, span.e) === span.text,
    })),
  };
}

export type Inspection = Awaited<ReturnType<typeof inspectMessage>>;
export type LabMessage = { text: string; at: string; localAt?: string; source?: string };

export async function inspectThread(messages: LabMessage[], options: InspectionOptions = {}) {
  const events: KnownEvent[] = [];
  const output: Inspection[] = [];
  for (const message of messages) {
    const ctx = makeContext({ now: message.localAt ?? message.at, events, group: "实验场", sender: message.source });
    const inspection = await inspectMessage(message.text, ctx, options);
    output.push(inspection);
    for (const item of inspection.result.items) {
      if (item.duplicateOf) continue;
      events.push({ id: item.id, title: item.title, subject: item.subject?.value, kind: item.kind,
        start: item.when?.value.start, group: ctx.group, lastMentionAt: ctx.now.getTime() });
    }
  }
  return output;
}
