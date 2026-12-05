import {valid, overlap, similarity} from "../../../web/src/intel/fusion/types.ts";

const negative = new Set(["negation", "defer", "uncertain", "completed_exemption", "conditional_exemption"]);
const protectedFields = new Set(["time", "condition", "audience"]);
const inside = (child, parent) => child.s >= parent.s && child.e <= parent.e;

function protectedTask(frames, frame, i) {
  return frame.parent != null || frame.change || frame.time || frame.sharedTime || frame.semanticTimes?.length ||
    frames.some((other, j) => i !== j && (other.parent === i || other.time?.owner === i || other.action?.owner === i ||
      other.semanticTimes?.some(t => t.owner === i)));
}

function formatPart(raw, frame, part, index) {
  const existing = frame.fields.filter(f => inside(f, part.span));
  const fields = [...existing, ...part.fields.filter(f => !existing.some(g => f.type === g.type))];
  const action = fields.find(f => f.type === "action");
  if (!action || fields.some(f => !valid(raw, f) || !inside(f, part.span))) return null;
  return {...frame, span: part.span, fields, action: {owner: index, evidence: action}};
}

export function conflictOptions(row, base, plans) {
  const {text} = row;
  const options = new Map();
  const frames = base.frames;
  for (const [index, frame] of frames.entries()) {
    if (frame.role !== "task" || !valid(text, frame.span) || protectedTask(frames, frame, index)) continue;
    for (const plan of plans) {
      const grounded = plan.frames.filter(f => f.role && valid(text, f.span) &&
        f.fields.every(field => valid(text, field) && inside(field, f.span)));
      for (const scope of grounded) {
        if (!negative.has(scope.role) || overlap(scope.span, frame.span) < .75 * (scope.span.e - scope.span.s) ||
            overlap(scope.span, frame.span) < .35 * (frame.span.e - frame.span.s)) continue;
        if (frames.some((g, i) => i !== index && overlap(g.span, scope.span))) continue;
        const survivors = grounded.filter(f => f.role === "task" && inside(f.span, frame.span) &&
          !overlap(f.span, scope.span) && f.fields.some(field => field.type === "action") &&
          f.fields.some(field => field.type === "object"));
        const protectedEvidence = frame.fields.filter(f => protectedFields.has(f.type));
        const active = survivors.length === 1 && protectedEvidence.every(f => inside(f, survivors[0].span)) ?
          formatPart(text, frame, survivors[0], index) : null;
        if (!active && (protectedEvidence.length || survivors.length || similarity(scope.span, frame.span) < .62)) continue;
        const proposal = !active && scope.role.endsWith("exemption") &&
          !scope.fields.some(f => f.type === "negative" || f.type === "condition") ? null : scope;
        if (!proposal) continue;
        const rewritten = {role: scope.role, span: scope.span, fields: scope.fields, parent: null,
          reviewReason: "原文有非执行表述，需人工核对"};
        const replacements = [rewritten, ...(active ? [active] : [])].sort((a,b) => a.span.s - b.span.s);
        const key = JSON.stringify([index, scope.role, scope.span.s, scope.span.e, active?.span.s, active?.span.e]);
        const duplicate = options.get(key);
        if (duplicate) {
          duplicate.votes++;
          continue;
        }
        const remap = old => old == null ? old : old < index ? old :
          old === index ? index + replacements.indexOf(active) : old + replacements.length - 1;
        const shift = ref => ({...ref, owner: remap(ref.owner)});
        const result = frames.flatMap((f, i) => i === index ? replacements.map(g => g.action ?
          {...g, action: shift(g.action)} : g) : [{...f, parent: remap(f.parent),
          ...(f.action ? {action: shift(f.action)} : {}), ...(f.time ? {time: shift(f.time)} : {}),
          ...(f.semanticTimes ? {semanticTimes: f.semanticTimes.map(shift)} : {})}]);
        if (result.some((f, i) => i && f.span.s < result[i - 1].span.e)) continue;
        options.set(key, {index, scope: scope.span, child: frame.span, survivor: active?.span ?? null,
          votes: 1, role: scope.role, output: {...base, frames: result, starts: result.slice(1).map(f => f.span.s)},
          features: {trim: Number(Boolean(active)), align: similarity(scope.span, frame.span),
            official: Number(row.sender === "official"), scopeLength: Math.min(64, scope.span.e - scope.span.s) / 64,
            hasEvidence: Number(scope.fields.some(f => f.type === "negative" || f.type === "condition")),
            [scope.role]: 1}});
      }
    }
  }
  return [...options.values()];
}
