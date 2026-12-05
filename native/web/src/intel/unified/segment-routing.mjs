import { changeCue, uncertainty } from "../fusion/adapters.ts";
import { overlap, similarity, valid } from "../fusion/types.ts";
import { splicePlan } from "./segment-splice.mjs";

const task = f => f.role === "task";
const unsafe = /先别|不要|不得|不准|不许|不用|不必|无需|无须|暂缓|先缓|暂不|禁止|免交|免领|免写|请勿/u;
const condition = /如果|要是|假如|只有|只要|的话|才能|才可以/u;
const interiors = /^[\s，,。；;、！？!?]*$/u;
const negativeRole = new Set(["negation", "defer", "completed_exemption", "conditional_exemption"]);
const relevantFields = new Set(["action", "object", "condition", "time", "audience", "negative"]);
const inside = (a, b) => a.s >= b.s && a.e <= b.e;
const positions = frames => frames.slice(1).map(frame => frame.span.s);

function protectedFrame(frames, i) {
  const f = frames[i];
  return f.parent != null || f.change || f.sharedTime ||
    frames.some((other, j) => j !== i && (other.parent === i || other.time?.owner === i ||
      other.action?.owner === i || other.semanticTimes?.some(t => t.owner === i)));
}

function acceptedFields(raw, frame) {
  const allowed = frame.fields.filter(field => relevantFields.has(field.type) && inside(field, frame.span) && valid(raw, field));
  const action = allowed.filter(f => f.type === "action");
  const object = allowed.filter(f => f.type === "object");
  const triggers = allowed.filter(f => f.type === "condition");
  if (action.length > 1 || object.length > 1 || (action[0] && object[0] && overlap(action[0], object[0])) ||
    allowed.some(f => f.type === "negative") ||
    triggers.length > 1 || (condition.test(frame.span.text) && !triggers.length) ||
    triggers.some(c => [action[0], object[0]].some(f => f && overlap(c, f)))) return null;
  return allowed;
}

export function changed(base, edit) {
  const {frames} = base;
  if (edit.type === "splice") return {...base, frames: edit.frames, starts: positions(edit.frames)};
  if (edit.type === "plan") {
    const output = edit.frames.map(frame => task(frame) ? {...frame, reviewReason: "研究解码候选，事项需人工确认"} : frame);
    return {...base, frames: output, starts: positions(output)};
  }
  const formatted = edit.frames.map(frame => ({
    ...frame, parent: null, reviewReason: edit.type === "suppress" ?
      "原文包含否定或豁免，需确认是否执行" : "由原文补充的事项，需要人工确认",
  }));
  const ordered = frames.flatMap((frame, i) => {
    if (edit.index !== i) return [{frame, old: i}];
    return formatted.map((f, j) => ({frame: f, old: j === 0 ? i : null, introduced: true}));
  });
  if (edit.index === null) ordered.push(...formatted.map(frame => ({frame, old: null, introduced: true})));
  ordered.sort((a, b) => a.frame.span.s - b.frame.span.s);
  const remap = new Map(ordered.flatMap(({old}, i) => old == null ? [] : [[old, i]]));
  const owner = i => remap.get(i) ?? i;
  const output = ordered.map(({frame, introduced}, i) => {
    if (introduced) {
      const action = frame.fields.find(f => f.type === "action");
      return {...frame, ...(action && task(frame) ? {action: {evidence: action, owner: i}} : {})};
    }
    return {...frame, parent: frame.parent == null ? null : owner(frame.parent),
      ...(frame.action ? {action: {...frame.action, owner: owner(frame.action.owner)}} : {}),
      ...(frame.time ? {time: {...frame.time, owner: owner(frame.time.owner)}} : {}),
      ...(frame.semanticTimes ? {semanticTimes: frame.semanticTimes.map(t => ({...t, owner: owner(t.owner)}))} : {})};
  });
  return {...base, frames: output, starts: positions(output)};
}

export function editCandidates(row, base, fast, plans, splice = false) {
  const raw = row.text;
  const {frames} = base;
  const positive = row.sender !== "peer" && !changeCue.test(raw) && !uncertainty.test(raw);
  const edits = new Map();
  function offer(type, index, proposed, rank, score, allowed = type === "suppress" || row.sender === "official") {
    const key = JSON.stringify([type, index, ...proposed.map(f => [f.span.s, f.span.e, f.role])]);
    const prev = edits.get(key);
    if (prev) {
      prev.ranks.push(rank);
      return;
    }
    edits.set(key, {type, index, frames: proposed, ranks: [rank], scoreGap: plans[0].score - score, allowed});
  }
  for (const [rank, plan] of plans.entries()) {
    if (splice) {
      const spliced = splicePlan(row, base, fast, plan, plans, splice === "protect-attachments");
      if (spliced) offer("splice", null, spliced, rank, plan.score, true);
    }
    const history = f => f.role === "cancel" || f.role === "reschedule";
    const fingerprint = nodes => JSON.stringify(nodes.map(f => [f.role, f.span.s, f.span.e, f.parent]));
    if (fingerprint(plan.frames) !== fingerprint(frames) &&
        plan.frames.every(f => valid(raw, f.span) && f.fields.every(field => valid(raw, field))) &&
        !plan.frames.some(history)) {
      const protectedRoles = [...negativeRole, "uncertain"];
      const preserves = f => plan.frames.some(candidate => candidate.role === f.role && similarity(candidate.span, f.span) >= .75);
      const positivePlan = row.sender === "official" && !uncertainty.test(raw) && !changeCue.test(raw) &&
        !frames.some(f => history(f) || f.sharedTime || f.time || f.semanticTimes?.length ||
          (protectedRoles.includes(f.role) && !preserves(f))) &&
        !plan.frames.some(f => task(f) && (unsafe.test(f.span.text) ||
          !f.fields.some(field => field.type === "action" || field.type === "object")));
      offer("plan", null, plan.frames, rank, plan.score, positivePlan);
    }
    const active = plan.frames.flatMap(f => {
      if (!task(f) || !valid(raw, f.span) || unsafe.test(f.span.text)) return [];
      const fields = acceptedFields(raw, f);
      return fields ? [{span: f.span, role: "task", fields}] : [];
    });
    if (positive) for (const f of active) {
      const overlaps = frames.flatMap((origin, i) => overlap(origin.span, f.span) ? [i] : []);
      if (!overlaps.length) {
        const before = f.span.s === 0 || interiors.test(raw[f.span.s - 1]);
        const after = f.span.e === raw.length || interiors.test(raw[f.span.e]);
        if (before && after && !fast.frames.some(g => negativeRole.has(g.role) && similarity(g.span, f.span) >= .55)) {
          offer("add", null, [f], rank, plan.score);
        }
      } else if (overlaps.length === 1) {
        const [i] = overlaps;
        const frame = frames[i];
        if (["uncertain", "requirement"].includes(frame.role) && similarity(frame.span, f.span) >= .48 &&
          !unsafe.test(frame.span.text) && !protectedFrame(frames, i) &&
          !fast.frames.some(g => negativeRole.has(g.role) && similarity(g.span, f.span) >= .55)) {
          offer("recover", i, [f], rank, plan.score);
        }
      }
    }
    for (const [i, frame] of frames.entries()) {
      if (!task(frame) || protectedFrame(frames, i) || !valid(raw, frame.span)) continue;
      if (frame.time || frame.semanticTimes?.length || frame.fields.some(f => f.type === "condition")) continue;
      if (positive && !unsafe.test(frame.span.text)) {
        const parts = active.filter(f => inside(f.span, frame.span));
        if (parts.length === 2 && parts[0].span.s === frame.span.s && parts[1].span.e === frame.span.e &&
            interiors.test(raw.slice(parts[0].span.e, parts[1].span.s)) &&
            frame.fields.every(f => parts.some(p => inside(f, p.span)))) offer("split", i, parts, rank, plan.score);
      }
      if (changeCue.test(frame.span.text) || /[「『“‘《]|写着|标着|题目|印着|贴着/u.test(frame.span.text)) continue;
      const negative = plan.frames.find(f => negativeRole.has(f.role) && valid(raw, f.span) &&
        unsafe.test(f.span.text) && similarity(frame.span, f.span) >= .58);
      if (negative && frames.filter(f => task(f) && overlap(f.span, negative.span)).length === 1) {
        offer("suppress", i, [{span: frame.span, role: "uncertain", fields: frame.fields}], rank, plan.score);
      }
    }
  }
  return [...edits.values()].map(edit => {
    const old = edit.index === null ? null : frames[edit.index];
    const oldTasks = frames.filter(task);
    const newTasks = edit.frames.filter(task);
    const fieldTypes = edit.frames.flatMap(f => f.fields.map(g => g.type));
    const support = taskLike => Math.max(0, ...edit.frames.flatMap(f => fast.frames.filter(taskLike).map(g => similarity(g.span, f.span))));
    return {...edit, features: {
      ["kind-" + edit.type]: 1,
      "source-official": Number(row.sender === "official"),
      "source-peer": Number(row.sender === "peer"),
      "consensus": edit.ranks.length / plans.length,
      "rank": edit.ranks[0] / plans.length,
      "gap": Math.min(15, edit.scoreGap) / 15,
      "baseline-tasks": Math.min(4, oldTasks.length) / 4,
      "introduced-tasks": Math.min(4, newTasks.filter(f => !oldTasks.some(g => similarity(f.span, g.span) >= .55)).length) / 4,
      "missing-tasks": Math.min(4, oldTasks.filter(g => !newTasks.some(f => similarity(f.span, g.span) >= .55)).length) / 4,
      "new-task-count": Math.min(4, newTasks.length) / 4,
      "baseline-size": Math.min(5, frames.length) / 5,
      "message-length": Math.min(raw.length, 80) / 80,
      "edit-length": edit.frames.reduce((n, f) => n + f.span.e - f.span.s, 0) / Math.max(1, raw.length),
      "core-positive": support(task),
      "core-negative": support(f => negativeRole.has(f.role)),
      "prior-overlap": old ? Math.max(...edit.frames.map(f => similarity(old.span, f.span))) : 0,
      "condition": Number(fieldTypes.includes("condition")),
      "object": Number(fieldTypes.includes("object")),
      "action": Number(fieldTypes.includes("action")),
      "time": Number(fieldTypes.includes("time")),
      "uppercase": Number(/[A-Z0-9]/u.test(raw)),
      "negation": Number(unsafe.test(raw)),
    }};
  });
}

export function selectEdit(edits, model, threshold = model.threshold) {
  const scores = edits.map(edit => !edit.allowed ? -100 : Object.entries(edit.features).reduce(
    (logit, [feature, value]) => logit + (model.weights[feature] ?? 0) * value, model.intercept));
  const selected = scores.findIndex((value, i) => edits[i].allowed && value >= threshold && value === Math.max(...scores));
  return {selected, scores};
}
