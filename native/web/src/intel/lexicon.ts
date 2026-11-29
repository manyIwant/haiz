/**
 * 校园语义词典 · campus terms that depend on a school, a class or a habit. HAIZ ships a few
 * defaults (marked builtin); the student confirms or edits what a term means for them and the
 * engines read that dictionary: rules map through it, Lite/Deep get it injected as context. No
 * class needs its own model.
 */
import type { BellPeriod, Context, LexiconEntry, ScheduleContext } from "./types";

export const BUILTIN_LEXICON: LexiconEntry[] = [
  { term: "晚一", kind: "time", value: "evening:1:start", by: "builtin" },
  { term: "晚二", kind: "time", value: "evening:2:start", by: "builtin" },
  { term: "晚三", kind: "time", value: "evening:3:start", by: "builtin" },
  { term: "晚修", kind: "time", value: "evening:1:start", by: "builtin" },
  { term: "晚自习", kind: "time", value: "evening:1:start", by: "builtin" },
  { term: "早读", kind: "time", value: "morningRead", by: "builtin" },
  { term: "大课间", kind: "time", value: "bigBreak", by: "builtin" },
  { term: "午休", kind: "time", value: "lunch", by: "builtin" },
  { term: "放学", kind: "time", value: "dismiss", by: "builtin" },
  { term: "返校", kind: "time", value: "return", by: "builtin" },
  { term: "学委", kind: "person", value: "学习委员", by: "builtin" },
  { term: "课代表", kind: "person", value: "课代表", by: "builtin" },
  { term: "班长", kind: "person", value: "班长", by: "builtin" },
  { term: "周测", kind: "thing", value: "每周小测验", by: "builtin" },
  // needs the student: ships empty so HAIZ asks instead of guessing
  { term: "老地方", kind: "place", value: "", by: "builtin" },
  { term: "数学小本", kind: "thing", value: "", by: "builtin" },
];

/** the student's entries win over the builtin ones of the same term */
export function mergeLexicon(mine: LexiconEntry[]): LexiconEntry[] {
  const m = new Map<string, LexiconEntry>();
  for (const e of BUILTIN_LEXICON) m.set(e.term, e);
  for (const e of mine) if (e.term.trim()) m.set(e.term.trim(), { ...e, term: e.term.trim(), by: "mine" });
  return [...m.values()].sort((a, b) => b.term.length - a.term.length);
}
export const lookup = (ctx: Context, term: string) => ctx.lexicon.find((e) => e.term === term);

/** a default bell schedule (the demo school's), Monday-first timetable from the identity */
export function defaultSchedule(week: string[][], boarding = true): ScheduleContext {
  const periods: BellPeriod[] = [
    { n: 1, start: "07:40", end: "08:20" }, { n: 2, start: "08:30", end: "09:10" }, { n: 3, start: "09:40", end: "10:20" },
    { n: 4, start: "10:30", end: "11:10" }, { n: 5, start: "11:20", end: "12:00" }, { n: 6, start: "14:30", end: "15:10" },
    { n: 7, start: "15:20", end: "16:00" }, { n: 8, start: "16:10", end: "16:50" },
  ];
  return {
    periods,
    evening: [{ n: 1, start: "19:00", end: "19:45" }, { n: 2, start: "19:55", end: "20:40" }, { n: 3, start: "20:50", end: "21:40" }],
    morningRead: "07:00",
    bigBreak: { start: "09:10", end: "09:40" },
    lunch: { start: "12:00", end: "14:30" },
    dismiss: "16:50",
    returnTime: boarding ? { weekday: 7, time: "17:30" } : null,
    week,
    boarding,
  };
}

/** resolve a time anchor value (from the lexicon) to "HH:mm", or null when the student has not set it */
export function anchorTime(s: ScheduleContext, value: string): { hhmm: string; weekday?: number } | null {
  const ev = /^evening:(\d):(start|end)$/.exec(value);
  if (ev) { const p = s.evening.find((x) => x.n === +ev[1]); return p ? { hhmm: ev[2] === "start" ? p.start : p.end } : null; }
  const pd = /^period:(\d+):(start|end)$/.exec(value);
  if (pd) { const p = s.periods.find((x) => x.n === +pd[1]); return p ? { hhmm: pd[2] === "start" ? p.start : p.end } : null; }
  if (value === "morningRead") return s.morningRead ? { hhmm: s.morningRead } : null;
  if (value === "bigBreak") return s.bigBreak ? { hhmm: s.bigBreak.start } : null;
  if (value === "lunch") return s.lunch ? { hhmm: s.lunch.start } : null;
  if (value === "dismiss") return s.dismiss ? { hhmm: s.dismiss } : null;
  if (value === "return") return s.returnTime ? { hhmm: s.returnTime.time, weekday: s.returnTime.weekday } : null;
  if (/^\d{1,2}:\d{2}$/.test(value)) return { hhmm: value.padStart(5, "0") };
  return null;
}
