const task = frame => frame.role === "task";
const exact = (a, b) => a.s === b.s && a.e === b.e && a.type === b.type;

export function agreedTasks({joint, factorized}) {
  return joint.frames.filter(task).flatMap(frame => {
    const partner = factorized.frames.find(f => task(f) && exact(f.span, frame.span));
    if (!partner) return [];
    const fields = frame.fields.filter(field => partner.fields.some(f => exact(f, field)));
    return ["action", "object"].every(type => fields.some(f => f.type === type)) ? [{...frame, fields}] : [];
  });
}
