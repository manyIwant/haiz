import {changeCue, uncertainty} from "../fusion/adapters.ts";
import {valid} from "../fusion/types.ts";

const boundary = /[，,。；;！？!?\n]/u;
const unchangedAfterTitle = /^\s*(?:(?:仍然|仍|还是)?(?:照常|不变|按原(?:计划|安排|时间)|维持原(?:计划|安排|时间))|(?:并不|不再|不|没有|没|并非)(?:取消|改期|延期))/u;
const quotation = /[「」『』“”‘’《》"']/u;
const unconfirmed = /(?:还|尚|并)?没(?:有)?(?:查证|核对|确认)|(?:未经|尚未)(?:核对|确认|查证)/u;
const uncertain = text => uncertainty.test(text) || unconfirmed.test(text);
const implicit = /(?:刚才|之前|上一条|前面|方才)(?:通知的|布置的|说的)?(?:那件事|那一项|那项|的任务|事项)/u;
const normal = text => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
const eligible = (row,event) => event.group === (row.channel ?? row.events?.[0]?.group) && !event.done &&
  event.status !== "done" && event.status !== "cancelled";

// A literal title followed by an explicit keep instruction is contradictory
// evidence, not a valid target for a change elsewhere in a mixed notice.
function explicitlyKept(clause, title) {
  if ([...normal(title)].length < 3) return false;
  for (let at = clause.indexOf(title); at >= 0; at = clause.indexOf(title, at + title.length)) {
    if (unchangedAfterTitle.test(clause.slice(at + title.length))) return true;
  }
  return false;
}

export function historyEvidence(row, frame) {
  if (frame.change?.state !== "review") return "unchanged";
  const selected = frame.change.candidates[0];
  const events = (row.events ?? []).filter(e => eligible(row,e));
  const event = events.find(e => e.id === selected);
  const text = frame.span.text;
  const cue = changeCue.exec(text);
  if (!event || row.sender !== "official" || !valid(row.text,frame.span) || !cue ||
      uncertain(text) || quotation.test(text)) return "unverified";
  const absoluteCue = frame.span.s + cue.index;
  let left = absoluteCue, right = absoluteCue + cue[0].length;
  while (left > 0 && !boundary.test(row.text[left-1])) left--;
  while (right < row.text.length && !boundary.test(row.text[right])) right++;
  if (explicitlyKept(row.text.slice(left,right),event.title)) return "conflicting";
  const title = normal(event.title);
  const before = text.slice(0,cue.index).split(boundary).at(-1);
  const after = text.slice(cue.index + cue[0].length).split(boundary)[0];
  const namedFields = frame.fields.filter(f => f.type === "target" && valid(row.text,f) &&
    f.s >= frame.span.s && f.e <= frame.span.e).map(f => f.text);
  const candidatePlaces = [before, ...namedFields, ...(frame.role === "cancel" ? [after] : [])];
  if ([...title].length >= 3 && candidatePlaces.some(place => normal(place).includes(title))) return "named";
  if (events.length === 1 && [...title].length >= 3 && implicit.test(before)) return "explicit-reference";
  return "unverified";
}

export function verifyHistory(row, output, allowReference) {
  const frames = output.frames.map(frame => {
    if (!(["cancel","reschedule"].includes(frame.role))) return frame;
    const evidence = historyEvidence(row,frame);
    if (evidence === "unchanged" || evidence === "named" || (allowReference && evidence === "explicit-reference")) return frame;
    return {...frame,change:{state:"blocked",candidates:[],reason:evidence === "conflicting" ? "原文说该事项照常，未关联到本次变更" : "原文未明确识别该历史事项，需核对"}};
  });
  return {...output,frames};
}

export function realignHistory(row, output, onlyLiteralConflict = false) {
  const revised = output.frames.map((frame, index) => {
    if (!(["cancel","reschedule"].includes(frame.role)) || historyEvidence(row,frame) !== "unverified") return frame;
    const candidate = frame.change.candidates[0];
    const event = (row.events ?? []).find(e => e.id === candidate && eligible(row,e));
    const cue = changeCue.exec(frame.span.text);
    if (!event || !cue || row.sender !== "official" || !valid(row.text,frame.span) ||
        [...normal(event.title)].length < 3) return frame;
    const cueOffset = frame.span.s + cue.index;
    let left = cueOffset;
    let right = cueOffset + cue[0].length;
    while (left > 0 && !boundary.test(row.text[left-1])) left--;
    while (right < row.text.length && !boundary.test(row.text[right])) right++;
    const clause = row.text.slice(left,right);
    if (quotation.test(clause) || uncertain(clause)) return frame;
    const named = clause.indexOf(event.title);
    if (named < 0 || named !== clause.lastIndexOf(event.title)) return frame;
    const start = left + named;
    const stop = start + event.title.length;
    if (frame.role === "reschedule" && stop > cueOffset) return frame;
    const s = Math.min(frame.span.s,start), e = Math.max(frame.span.e,stop);
    if ((s === frame.span.s && e === frame.span.e) ||
        output.frames.some((other,i) => i !== index && Math.min(e,other.span.e)>Math.max(s,other.span.s))) return frame;
    return {...frame,span:{s,e,text:row.text.slice(s,e)}};
  });
  const frames = revised.some((f,i) => i > 0 && f.span.s < revised[i-1].span.e) ? output.frames : revised;
  const aligned = verifyHistory(row,{...output,frames,starts:frames.slice(1).map(f => f.span.s)},true);
  if (!onlyLiteralConflict) return aligned;
  const guarded = aligned.frames.map((frame,i) => {
    const original = frames[i];
    if (frame.change?.state !== "blocked" || original.change?.state !== "review") return frame;
    const event = (row.events ?? []).find(e => e.id === original.change.candidates[0] && eligible(row,e));
    const title = event && normal(event.title);
    return title && [...title].length >= 3 && normal(row.text).includes(title) ? frame : original;
  });
  return guarded.every((frame,i) => frame === output.frames[i]) ? output : {...aligned,frames:guarded};
}
