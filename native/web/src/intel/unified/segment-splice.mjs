import { changeCue, uncertainty } from "../fusion/adapters.ts";
import { overlap, similarity, valid } from "../fusion/types.ts";

const protectedRoles = new Set(["cancel", "reschedule", "defer", "negation", "conditional_exemption", "completed_exemption"]);
const evidenceTypes = new Set(["time", "condition", "audience"]);
const forbidden = /先别|不要|不得|不准|不许|不用|不必|无需|无须|暂缓|先缓|禁止|免交|免领|免写|请勿/u;
const identity = f => f.role + "/" + f.span.s + "/" + f.span.e;
const grounded = (raw, frame) => valid(raw, frame.span) && frame.fields.every(field =>
  valid(raw, field) && field.s >= frame.span.s && field.e <= frame.span.e);

function owners(frame) {
  return [frame.parent, frame.action?.owner, frame.time?.owner, ...(frame.semanticTimes ?? []).map(t => t.owner)]
    .filter(i => Number.isInteger(i) && i >= 0);
}

function reindex(frame, toIndex) {
  return {...frame, parent: frame.parent == null ? null : toIndex(frame.parent),
    ...(frame.action ? {action: {...frame.action, owner: toIndex(frame.action.owner)}} : {}),
    ...(frame.time ? {time: {...frame.time, owner: toIndex(frame.time.owner)}} : {}),
    ...(frame.semanticTimes ? {semanticTimes: frame.semanticTimes.map(t => ({...t, owner: toIndex(t.owner)}))} : {})};
}

export function splicePlan(row, original, fast, candidate, siblings, protectAttachments = false) {
  const raw = row.text;
  const existing = original.frames;
  const fresh = candidate.frames;
  if (row.sender !== "official" || !fresh.length ||
      fresh.some((frame, i) => !grounded(raw, frame) || (i && frame.span.s < fresh[i - 1].span.e))) return null;
  const candidatePositions = new Map(fresh.map((frame, i) => [identity(frame), i]));
  const basePositions = new Map(existing.map((frame, i) => [identity(frame), i]));
  if (candidatePositions.size !== fresh.length || basePositions.size !== existing.length) return null;
  const anchor = new Map(existing.flatMap((frame, i) => candidatePositions.has(identity(frame)) ?
    [[i, candidatePositions.get(identity(frame))]] : []));
  const fixed = new Set(anchor.values());
  if (!anchor.size || (anchor.size === existing.length && fixed.size === fresh.length)) return null;
  const positive = f => f.role === "task" && f.fields.some(g => g.type === "action" || g.type === "object");
  const newFrames = fresh.filter((_, i) => !fixed.has(i));
  const followed = f => f.fields.some(g => g.type === "action") && f.fields.some(g => g.type === "object") &&
    new Set(siblings.filter(x => x.frames.some(g => identity(g) === identity(f))).map(x => x.head)).size > 1;
  for (const [i, frame] of existing.entries()) {
    if (anchor.has(i)) {
      if (owners(frame).some(j => !anchor.has(j))) return null;
      continue;
    }
    if ((protectAttachments && frame.parent != null) || protectedRoles.has(frame.role) ||
        frame.change || frame.sharedTime || frame.time ||
        frame.semanticTimes?.length || frame.fields.some(f => evidenceTypes.has(f.type))) return null;
    if (frame.role === "uncertain" && (uncertainty.test(frame.span.text) || changeCue.test(frame.span.text) ||
        forbidden.test(frame.span.text) || !newFrames.some(f => positive(f) && similarity(f.span, frame.span) >= .8 && followed(f)))) return null;
  }
  for (const [i, frame] of fresh.entries()) {
    if (fixed.has(i)) continue;
    if (protectedRoles.has(frame.role) || frame.change || frame.sharedTime || frame.time || frame.semanticTimes?.length ||
        owners(frame).some(owner => owner < 0 || owner >= fresh.length)) return null;
    if (frame.role === "task" && (!positive(frame) || uncertainty.test(frame.span.text) || changeCue.test(frame.span.text) ||
        forbidden.test(frame.span.text) || fast.frames.some(other => protectedRoles.has(other.role) &&
          overlap(other.span, frame.span) >= .6 * (frame.span.e - frame.span.s)))) return null;
  }
  return fresh.map((frame, i) => {
    if (!fixed.has(i)) return frame.role === "task" ? {...frame, reviewReason: "局部结构调整待人工确认"} : frame;
    const base = existing[basePositions.get(identity(frame))];
    return reindex(base, j => anchor.get(j) ?? j);
  });
}
