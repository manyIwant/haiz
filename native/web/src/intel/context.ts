import { defaultSchedule, mergeLexicon } from "./lexicon";
import type { Context, KnownEvent, LexiconEntry } from "./types";

/** the demo school's timetable, Monday-first (same as data/demo.ts WEEK) */
export const DEMO_WEEK: string[][] = [
  ["语文", "数学", "物理", "英语", "生物", "体育", "历史", "班会"],
  ["数学", "英语", "化学", "物理", "语文", "信息技术", "生物", "阅读"],
  ["英语", "物理", "数学", "语文", "历史", "物理实验", "物理实验", "美术"],
  ["语文", "化学", "数学", "英语", "物理", "生物", "体育", "历史"],
  ["数学", "语文", "英语", "物理", "化学", "阅读", "信息技术", "班会"],
];
export function makeContext(o: { now?: Date | string; week?: string[][]; boarding?: boolean; lexicon?: LexiconEntry[]; events?: KnownEvent[]; memberships?: string[]; group?: string; sender?: string } = {}): Context {
  const now = o.now instanceof Date ? o.now : o.now ? new Date(o.now) : new Date();
  return {
    now,
    schedule: defaultSchedule(o.week ?? DEMO_WEEK, o.boarding ?? true),
    lexicon: mergeLexicon(o.lexicon ?? []),
    events: o.events ?? [],
    memberships: o.memberships ?? [],
    group: o.group, sender: o.sender,
  };
}
