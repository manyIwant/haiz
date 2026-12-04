import {valid} from "../fusion/types.ts";

const same = (a, b) => a.s === b.s && a.e === b.e;
const key = (field) => field.type + "/" + field.s + "/" + field.e;

export function attachActionEvidence(raw, frame, owner, proposals) {
  if (frame.role !== "task" || !valid(raw, frame.span)) return frame;
  const retained = proposals.flatMap(plan => plan.frames.filter(p => p.role === "task" && same(p.span, frame.span)));
  if (!retained.length) return frame;
  const pairFor = candidate => ["action", "object"].flatMap(type => {
    const matched = candidate.fields.filter(field => field.type === type && field.s >= frame.span.s &&
      field.e <= frame.span.e && valid(raw, field));
    return matched.length === 1 ? matched : [];
  });
  const pairs = retained.map(pairFor).filter(fields => fields.length === 2 &&
    (fields[0].e <= fields[1].s || fields[1].e <= fields[0].s) &&
    !fields.some(field => frame.fields.some(existing => existing.type === "condition" &&
      field.s < existing.e && field.e > existing.s)));
  const [first] = pairs;
  if (!first || pairs.some(other => key(other[0]) !== key(first[0]) || key(other[1]) !== key(first[1]))) return frame;
  const [action] = first;
  return {...frame, fields: [...frame.fields.filter(f => !["action","object"].includes(f.type)), ...first],
    action: {...frame.action, evidence: action, owner}};
}
