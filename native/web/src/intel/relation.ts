/**
 * 事件关系引擎 · independent of any model. Links a change (改期 / 取消 / 补充 / 免除) or a repeated
 * notice to an arrangement the student already has, by subject, the words of the arrangement, the
 * old time it names, the group it came from and how recently that arrangement was talked about.
 * A clear winner becomes the proposal's match; anything close or weak keeps alternatives and the
 * student chooses. Nothing here writes data.
 */
import { day0 } from "./time";
import type { Candidate, ChangeProposal, Context, KnownEvent, Understanding } from "./types";

const DAY = 864e5;
const sameDay = (a?: string | null, b?: string | null) => !!a && !!b && a.slice(0, 10) === b.slice(0, 10);
const weekday = (iso: string) => new Date(iso).getDay();

export function scoreTarget(ch: ChangeProposal, e: KnownEvent, ctx: Context): { score: number; why: string[] } {
  const why: string[] = [];
  let score = 0;
  const t = ch.target;
  if (e.status === "cancelled") return { score: -99, why: ["已取消"] };
  if (t.subject) {
    if (e.subject === t.subject || e.title.includes(t.subject)) { score += 3; why.push("同一科目"); }
    else if (e.subject) { score -= 3; why.push("科目不同"); }
  }
  for (const k of t.keywords) if (k.length >= 2 && e.title.includes(k)) { score += 2; why.push(`都提到「${k}」`); }
  for (const k of t.keywords) if (k.length === 1 && e.title.includes(k)) score += 0.5;
  if (t.text) {
    const a = t.text.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, ""), b = e.title.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, "");
    let common = 0;
    for (let i = 0; i < a.length - 1; i++) if (b.includes(a.slice(i, i + 2)) && !t.keywords.some((k) => k.includes(a.slice(i, i + 2)))) common++;
    if (common) { score += Math.min(3, common); why.push("用词相近"); }
  }
  if (t.oldWhen?.start && e.start) {
    if (sameDay(t.oldWhen.start, e.start)) { score += 3; why.push("原定日期一致"); }
    else if (weekday(t.oldWhen.start) === weekday(e.start) && Math.abs(new Date(t.oldWhen.start).getTime() - new Date(e.start).getTime()) < 8 * DAY) { score += 2; why.push("原定星期一致"); }
    else { score -= 2; why.push("原定时间不同"); }
  }
  if (ctx.group && e.group === ctx.group) { score += 1; why.push("同一个群"); }
  if (e.lastMentionAt) {
    const age = (ctx.now.getTime() - e.lastMentionAt) / DAY;
    if (age < 1) { score += 2; why.push("刚刚提到过"); } else if (age < 3) score += 1;
  }
  if (e.start && new Date(e.start) < day0(ctx.now) && ch.op !== "amend") score -= 1;
  // a bare 「改成周三交吧」 needs something recent from the same group to point at
  if (!t.subject && !t.keywords.some((k) => k.length >= 2) && !t.oldWhen) score += 0;
  return { score, why };
}

export function relate(u: Understanding, ctx: Context): Understanding {
  const pool: KnownEvent[] = [
    ...ctx.events.filter((e) => e.status !== "cancelled"),
    // items of this very message can be the target of a change in the same message
    ...u.items.map((i) => ({ id: i.id, title: i.title, subject: i.subject?.value, kind: i.kind, start: i.when?.value.start, group: ctx.group, lastMentionAt: ctx.now.getTime() } as KnownEvent)),
  ];
  for (const ch of u.changes) {
    if (ch.target.inMessageItem) { ch.match = { eventId: ch.target.inMessageItem, score: 5, why: ["同一条消息里刚说的事项"] }; continue; }
    // a change can point at an item said earlier in this message, never at one said after it
    const later = new Set(u.items.filter((i) => i.span.s > ch.span.s).map((i) => i.id));
    const scored = pool.filter((e) => !later.has(e.id)).map((e) => ({ e, ...scoreTarget(ch, e, ctx) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
    const best = scored[0], second = scored[1];
    const vague = !ch.target.subject && !ch.target.keywords.some((k) => k.length >= 2) && !ch.target.oldWhen;
    const need = vague ? 3 : 4;
    if (best && best.score >= need && (!second || best.score - second.score >= 2)) ch.match = { eventId: best.e.id, score: best.score, why: best.why };
    // the only arrangement that fits at all (still only a proposal the student confirms)
    else if (best && !second && best.score >= 2) ch.match = { eventId: best.e.id, score: best.score, why: [...best.why, "唯一可能的事项"] };
    else ch.match = null;
    ch.alternatives = scored.slice(0, 4).map((x) => ({ eventId: x.e.id, score: x.score }));
  }
  for (const it of u.items) it.duplicateOf = dupOf(it, ctx);
  return u;
}

function dupOf(it: Candidate, ctx: Context): Candidate["duplicateOf"] {
  let best: { eventId: string; score: number } | null = null;
  for (const e of ctx.events) {
    if (e.status === "cancelled") continue;
    let s = 0;
    if (it.subject && (e.subject === it.subject.value)) s += 2; else if (it.subject && e.subject) continue;
    const a = it.title.replace(/[^一-龥A-Za-z0-9]/g, ""), b = e.title.replace(/[^一-龥A-Za-z0-9]/g, "");
    let common = 0;
    for (let i = 0; i < a.length - 1; i++) if (b.includes(a.slice(i, i + 2))) common++;
    const overlap = common / Math.max(1, Math.min(a.length, b.length) - 1);
    s += overlap * 4;
    if (it.when?.value.start && e.start) s += sameDay(it.when.value.start, e.start) ? 2 : -2;
    if (s >= 5 && (!best || s > best.score)) best = { eventId: e.id, score: +s.toFixed(2) };
  }
  return best;
}
