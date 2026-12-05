import { overlap, similarity, valid } from "../../../web/src/intel/fusion/types.ts";

const negation = /先不要|先不必|先别|暂且别|暂时别|别再|不要|不用|不必|无需|无须|不准|不许|禁止|勿|暂不|暂缓|先暂停|先缓/gu;
const scopeBreak = /[，,。；;！？!?\n]|不过|但是|而是|另外|另请|然后|改用|照常|仍应/u;
const past = /^(?:.{0,16})?(?:原来|后来|之前说|本来想|说的是|写着|印着|标着|提到|告诉我|我记得|原话是)/u;
const quotes = /「[^」]*」|『[^』]*』|“[^”]*”|‘[^’]*’|《[^》]*》|"[^"]*"/gu;
const supportRoles = new Set(["negation", "defer", "conditional_exemption", "completed_exemption"]);
const negativeField = f => f.type === "negative" || f.type === "exemption";
const split = /^[^，,。；;！？!?\n]*[，,。；;！？!?\s]*$/u;

export const hasPolarityCue = text => text.search(negation) >= 0;

export function evidenceForPolarity(raw, index, out, fast) {
  const frame = out.frames[index];
  const {span, fields} = frame;
  if (frame.role !== "task" || !valid(raw, span) || !split.test(span.text) || frame.parent != null || frame.change ||
      out.frames.some((other, i) => i !== index && (other.parent === index || other.action?.owner === index ||
        other.time?.owner === index || other.semanticTimes?.some(t => t.owner === index)))) return [];
  const actions = fields.filter(f => f.type === "action" && valid(raw, f));
  const action = actions.length === 1 ? actions[0] : undefined;
  if (!action || fields.some(f => f.type === "condition" && overlap(f, action))) return [];
  const quoted = [...raw.matchAll(quotes)].map(match => ({s: match.index, e: match.index + match[0].length}));
  const left = raw.slice(Math.max(0, span.s - 16), action.s).split(scopeBreak).at(-1);
  if (!left || past.test(left)) return [];
  const begin = action.s - left.length;
  return [...left.matchAll(negation)].flatMap(match => {
    const marker = {s: begin + match.index, e: begin + match.index + match[0].length, text: match[0]};
    if (quoted.some(fragment => overlap(fragment, marker)) ||
        fields.some(f => f.type === "condition" && overlap(f, marker))) return [];
    const gap = action.s - marker.e;
    if (gap > 10) return [];
    const corroborated = fields.some(f => negativeField(f) && valid(raw, f) && overlap(f, marker)) ||
      fast.frames.some(f => supportRoles.has(f.role) && similarity(f.span, span) >= .45 &&
        valid(raw, f.span) && overlap(f.span, marker));
    return [{index, marker, action, gap, corroborated}];
  });
}
