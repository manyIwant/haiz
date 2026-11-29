/**
 * ScheduleRepository · imports (Native 004). Every import is parse → preview → confirm → undo:
 * nothing changes until the student confirms, and the last import can be taken back.
 *
 * Supported now: a timetable grid as CSV / TSV (also what Excel or WPS gives when cells are copied
 * and pasted), and calendar files (.ics: exams, activities). Not yet: .xlsx files directly (save as
 * CSV or copy the cells), and timetable photos (OCR reads the words but not the grid reliably).
 */
import { getState, setState } from "../app/store";
import { WEEK, PERIODS, setWeek, type Course } from "../data/demo";
import { writeRecords } from "../identity/repo";
import { manual } from "../domain/ops";
import type { CampusItem } from "../domain/model";
import type { TimeValue } from "../intel/types";

const WD: Record<string, number> = { 一: 0, 二: 1, 三: 2, 四: 3, 五: 4, 六: 5, 日: 6, 天: 6, mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
const dayOf = (h: string) => { const m = /(?:周|星期|礼拜)([一二三四五六日天])/.exec(h) ?? /\b(mon|tue|wed|thu|fri|sat|sun)/i.exec(h); return m ? WD[m[1].toLowerCase()] : undefined; };

function splitRow(line: string): string[] {
  if (line.includes("\t")) return line.split("\t").map((x) => x.trim());
  const out: string[] = []; let cur = "", q = false;
  for (const ch of line) { if (ch === '"') q = !q; else if ((ch === "," || ch === "，") && !q) { out.push(cur.trim()); cur = ""; } else cur += ch; }
  out.push(cur.trim());
  return out;
}
/** 「数学」 「数学@一号楼302」 「数学 302 王老师」 */
function cell(s: string): Course | null {
  const t = s.replace(/^"|"$/g, "").trim();
  if (!t || /^[-—/]+$/.test(t)) return null;
  const [main, where] = t.split(/[@＠]/);
  const parts = main.split(/\s+/);
  const subject = parts[0];
  const room = (where ?? parts.find((p) => /\d{2,}/.test(p)) ?? "").trim();
  const teacher = parts.find((p) => /老师$/.test(p)) ?? "";
  const building = /^(.+?楼|.+?馆)/.exec(room)?.[1] ?? "";
  return { subject, room: room.replace(building, ""), building, teacher };
}

export type WeekPreview = { week: Course[][]; periods: number; filled: number; warnings: string[] };
export function parseTimetable(text: string): WeekPreview {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  const warnings: string[] = [];
  if (!lines.length) return { week: [], periods: 0, filled: 0, warnings: ["内容是空的"] };
  const head = splitRow(lines[0]);
  const cols = head.map(dayOf);
  if (cols.filter((c) => c !== undefined).length < 3) warnings.push("第一行没有认出「周一 … 周五」，按第 2–6 列依次当作周一到周五");
  const colDay = cols.filter((c) => c !== undefined).length >= 3 ? cols : head.map((_, i) => (i >= 1 && i <= 5 ? i - 1 : undefined));
  const rows = lines.slice(1);
  const n = Math.min(rows.length, PERIODS.length);
  if (rows.length > PERIODS.length) warnings.push(`有 ${rows.length} 行，铃声表只有 ${PERIODS.length} 节，多出的行没有导入`);
  const week: Course[][] = Array.from({ length: 5 }, (_, d) => Array.from({ length: PERIODS.length }, (_, p) => WEEK[d]?.[p] ? { ...WEEK[d][p] } : { subject: "", room: "", building: "", teacher: "" }));
  let filled = 0;
  for (let r = 0; r < n; r++) {
    const cells = splitRow(rows[r]);
    cells.forEach((c, i) => {
      const d = colDay[i];
      if (d === undefined || d > 4) return;
      const v = cell(c);
      week[d][r] = v ?? { subject: "", room: "", building: "", teacher: "" };
      if (v) filled++;
    });
  }
  if (!filled) warnings.push("没有读到任何课程");
  return { week, periods: n, filled, warnings };
}

/* ------------------------------------------------------------ .ics */
export type IcsEvent = { title: string; start: string; end: string | null; place?: string; allDay: boolean; weekly: boolean };
const unfold = (t: string) => t.replace(/\r/g, "").replace(/\n[ \t]/g, "");
const icsDate = (v: string): { iso: string; allDay: boolean } | null => {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?(Z)?/.exec(v);
  if (!m) return null;
  if (!m[4]) return { iso: `${m[1]}-${m[2]}-${m[3]}`, allDay: true };
  if (m[6]) { const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])); const p = (n: number) => String(n).padStart(2, "0"); return { iso: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`, allDay: false }; }
  return { iso: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`, allDay: false };
};
export function parseIcs(text: string): { events: IcsEvent[]; warnings: string[] } {
  const out: IcsEvent[] = [], warnings: string[] = [];
  for (const block of unfold(text).split("BEGIN:VEVENT").slice(1)) {
    const body = block.split("END:VEVENT")[0];
    const get = (k: string) => { const m = new RegExp(`^${k}(?:;[^:\\n]*)?:(.*)$`, "m").exec(body); return m?.[1]?.replace(/\\,/g, ",").replace(/\\n/g, " ").trim(); };
    const s = get("DTSTART"), e = get("DTEND"), title = get("SUMMARY");
    const ds = s ? icsDate(s) : null;
    if (!ds || !title) { warnings.push(`跳过一条没有时间或标题的日程`); continue; }
    out.push({ title, start: ds.iso, end: e ? icsDate(e)?.iso ?? null : null, place: get("LOCATION") || undefined, allDay: ds.allDay, weekly: /FREQ=WEEKLY/.test(get("RRULE") ?? "") });
  }
  if (out.some((x) => x.weekly)) warnings.push("每周重复的日程只导入第一次；课表请用表格导入");
  return { events: out.slice(0, 200), warnings };
}
export function icsToItems(evs: IcsEvent[]): CampusItem[] {
  return evs.map((e) => {
    const when: TimeValue = { start: e.start, end: e.end, deadline: false, precision: e.allDay ? "day" : "minute", label: "日历文件" };
    const it = manual(e.title, { kind: /考|测验|测试/.test(e.title) ? "exam" : "event", when, place: e.place });
    return { ...it, sources: [{ rawId: "", quote: e.title, at: Date.now(), source: "file", group: "日历文件" }], origin: { title: "explicit", when: "explicit", place: e.place ? "explicit" : undefined } };
  });
}

/* ------------------------------------------------------------ confirm / undo */
type Undo = { kind: "week"; week: Course[][] } | { kind: "items"; ids: string[] };
let undo: Undo | null = null;
export const canUndo = () => undo;

async function persistWeek(w: Course[][]) {
  const id = getState().identity?.id;
  setWeek(w);
  if (id) await writeRecords(id, { week: w });
  setState((s) => ({ weekRev: (s.weekRev ?? 0) + 1 }));
}
export async function applyWeek(w: Course[][]) {
  undo = { kind: "week", week: WEEK.map((d) => d.map((c) => ({ ...c }))) };
  await persistWeek(w);
}
export function applyItems(items: CampusItem[]) {
  undo = { kind: "items", ids: items.map((i) => i.id) };
  setState((s) => ({ items: [...items, ...s.items] }));
}
export async function undoLast(): Promise<string> {
  const u = undo; undo = null;
  if (!u) return "没有可以撤销的导入";
  if (u.kind === "week") { await persistWeek(u.week); return "已恢复导入前的课表"; }
  const ids = new Set(u.ids);
  setState((s) => ({ items: s.items.filter((i) => !ids.has(i.id)) }));
  return `已移除刚导入的 ${ids.size} 项`;
}
