/**
 * 指着原文改 · correcting the understanding by pointing at the original words. The student selects
 * a few characters of the message and says what they are (a time, a place, who it goes to, what the
 * thing is). The field then carries origin "user" and those words as its evidence, like every
 * other field. A time is still read by the rules from the selected words: pointing at 「下周三」
 * gives a date, pointing at 「考场」 gives no time and says so.
 */
import { readTime } from "./time";
import type { Candidate, Context, Span, Understanding } from "./types";

export type PointAs = "when" | "place" | "recipient" | "title";
export const POINT_LABEL: Record<PointAs, string> = { when: "时间", place: "地点", recipient: "交给", title: "事项" };

export function pointAt(u: Understanding, sel: { s: number; e: number }, as: PointAs, ctx: Context, decided: (id: string) => boolean = () => false): { u: Understanding; itemId: string } | { error: string } {
  const text = u.text.slice(sel.s, sel.e).trim();
  if (!text) return { error: "先选中原文里的几个字" };
  const s = sel.s + u.text.slice(sel.s, sel.e).indexOf(text);
  const span: Span = { s, e: s + text.length, text };
  const open = u.items.filter((i) => !decided(i.id));
  // the item whose words contain the selection, else the nearest one before it, else the first
  let c = open.find((i) => i.span.s <= s && s < i.span.e) ?? [...open].reverse().find((i) => i.span.s <= s) ?? open[0];
  let items = u.items;
  if (!c || (as === "title" && !(c.span.s <= s && s < c.span.e))) {
    // pointing at a thing HAIZ did not see at all makes it a new item
    if (as !== "title" && !c) return { error: "先选中这件事本身，再指出它的时间或地点" };
    if (as === "title") {
      const n: Candidate = { id: "pt" + s.toString(36) + Date.now().toString(36).slice(-3), kind: "event", title: text, materials: [], requirements: [], exceptions: [], steps: [], missing: ["when"], confidence: 1, span };
      items = [...items, n].sort((a, b) => a.span.s - b.span.s);
      return { u: { ...u, items }, itemId: n.id };
    }
  }
  let next: Candidate;
  if (as === "when") {
    const hit = readTime(text, { ...ctx });
    if (!hit) return { error: `「${text}」里读不出时间` };
    next = { ...c, when: { value: hit.field.value, origin: "user", evidence: span }, missing: c.missing.filter((m) => m !== "when") };
  } else if (as === "place") next = { ...c, place: { value: text, origin: "user", evidence: span }, missing: c.missing.filter((m) => m !== "place") };
  else if (as === "recipient") next = { ...c, recipient: { value: text.replace(/^(交给|交到|给)/, ""), origin: "user", evidence: span } };
  else next = { ...c, title: text };
  items = items.map((i) => (i.id === c!.id ? next : i));
  return { u: { ...u, items }, itemId: c.id };
}
