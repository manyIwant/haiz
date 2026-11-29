/**
 * Read models over the one item list: Today's digest, the legacy task / event shapes the existing
 * pages draw, time conflicts with the timetable and with each other.
 */
import type { Event, Task } from "../data/demo";
import { day0, fmtTime } from "../intel/time";
import type { ScheduleContext } from "../intel/types";
import type { CampusItem, HistoryEntry, RawMessage } from "./model";

const TODO_KINDS = new Set(["homework", "deadline", "bring", "notice", "exam", "event"]);
const ts = (i: CampusItem) => (i.when?.start ? new Date(i.when.start).getTime() : Infinity);

export function toTask(i: CampusItem, now = new Date()): Task {
  return { id: i.id, title: i.title, subject: i.subject ?? (i.kind === "event" ? "活动" : "日常"), due: i.when?.start ? fmtTime(i.when, now) : "时间待确认", note: [i.why, ...i.requirements].filter(Boolean).join("\n"), done: i.status === "done", urgent: !!i.when?.start && ts(i) - now.getTime() < 864e5 && ts(i) > now.getTime(), mine: i.sources.length === 0 };
}
export function toEvent(i: CampusItem, now = new Date()): Event | null {
  if (!i.when?.start) return null;
  // a dated deadline also marks the calendar (as 「截止」), so the week view shows the load
  const due = !["event", "exam", "notice"].includes(i.kind);
  if (due && !(i.when.deadline && (i.when.precision === "minute" || i.when.precision === "part"))) return null;
  const d = new Date(i.when.start);
  const day = Math.round((day0(d).getTime() - day0(now).getTime()) / 864e5);
  return { id: i.id, day, date: i.when.start.slice(0, 10), time: i.when.precision === "minute" || i.when.precision === "part" ? i.when.start.slice(11, 16) : "全天", title: due ? `截止 · ${i.title}` : i.title, place: i.place ?? "", kind: i.kind === "exam" ? "exam" : i.sources.some((s) => s.source === "class") ? "school" : i.sources.length ? "school" : "me" };
}
export function projectTasks(items: CampusItem[], now = new Date()): Task[] {
  return items.filter((i) => TODO_KINDS.has(i.kind) && (i.status === "active" || i.status === "done") && i.appliesToMe !== false).sort((a, b) => ts(a) - ts(b)).map((i) => toTask(i, now));
}
export function projectEvents(items: CampusItem[], now = new Date()): Event[] {
  return items.filter((i) => i.status === "active" && i.appliesToMe !== false).map((i) => toEvent(i, now)).filter(Boolean) as Event[];
}

export type Digest = {
  review: RawMessage[];
  changes: { item: CampusItem; entry: HistoryEntry }[];
  now: CampusItem[];
  week: CampusItem[];
  undated: CampusItem[];
  bring: { item: CampusItem; things: string[] }[];
  passed: CampusItem[];
  awayDays: number | null;
  notMine: number;
};

/** what deserves attention now — never a backlog of expired reminders */
export function digest(items: CampusItem[], raws: RawMessage[], lastSeenAt: number, now = new Date()): Digest {
  const t = now.getTime();
  const live = items.filter((i) => i.status === "active");
  const mine = live.filter((i) => i.appliesToMe !== false);
  const since = Math.max(lastSeenAt || 0, t - 3 * 864e5);
  const changes = items.flatMap((item) => item.history.filter((h) => h.at > since && h.by !== "me" && h.op !== "created" && h.op !== "migrated").map((entry) => ({ item, entry }))).sort((a, b) => b.entry.at - a.entry.at).slice(0, 6);
  const end36 = t + 36 * 36e5, end7 = t + 7 * 864e5;
  const startOfToday = day0(now).getTime();
  const nowL = mine.filter((i) => ts(i) >= startOfToday && ts(i) <= end36 && !(i.when?.precision === "minute" && ts(i) < t - 2 * 36e5)).sort((a, b) => ts(a) - ts(b));
  const week = mine.filter((i) => ts(i) > end36 && ts(i) <= end7).sort((a, b) => ts(a) - ts(b));
  const undated = mine.filter((i) => !i.when?.start && i.kind !== "notice");
  const tomorrowEnd = day0(new Date(t + 2 * 864e5)).getTime();
  const bring = mine.filter((i) => i.materials.length && ts(i) <= tomorrowEnd && ts(i) >= startOfToday).map((item) => ({ item, things: item.materials }));
  const passed = mine.filter((i) => ts(i) < startOfToday && i.kind !== "notice").sort((a, b) => ts(b) - ts(a));
  const review = raws.filter((r) => !r.settled && r.result && !r.result.irrelevant).sort((a, b) => b.receivedAt - a.receivedAt);
  const awayDays = lastSeenAt && t - lastSeenAt > 2 * 864e5 ? Math.floor((t - lastSeenAt) / 864e5) : null;
  return { review, changes, now: nowL, week, undated, bring, passed, awayDays, notMine: live.length - mine.length };
}

export type Conflict = { a: CampusItem; b?: CampusItem; lesson?: { n: number; subject: string }; why: string };
/** two timed arrangements within 30 min of each other, or an event during a lesson */
export function conflicts(items: CampusItem[], s: ScheduleContext): Conflict[] {
  const out: Conflict[] = [];
  const timed = items.filter((i) => i.status === "active" && i.appliesToMe !== false && i.when?.precision === "minute" && i.when.start && !i.when.deadline && (i.kind === "event" || i.kind === "exam"));
  for (let x = 0; x < timed.length; x++) for (let y = x + 1; y < timed.length; y++) {
    const d = Math.abs(ts(timed[x]) - ts(timed[y]));
    if (d < 30 * 6e4) out.push({ a: timed[x], b: timed[y], why: `时间相隔不到 30 分钟` });
  }
  for (const i of timed) {
    if (i.kind === "exam") continue;
    const d = new Date(i.when!.start!);
    const wd = (d.getDay() + 6) % 7;
    const hm = d.getHours() * 60 + d.getMinutes();
    s.periods.forEach((p, k) => {
      const [sh, sm] = p.start.split(":").map(Number), [eh, em] = p.end.split(":").map(Number);
      const subj = s.week[wd]?.[k];
      if (subj && hm >= sh * 60 + sm && hm < eh * 60 + em) out.push({ a: i, lesson: { n: p.n, subject: subj }, why: `与第 ${p.n} 节${subj}课时间重叠` });
    });
  }
  return out;
}
