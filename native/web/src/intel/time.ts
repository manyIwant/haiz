/**
 * 中文时间解析 with the student's own school day. Reads dates (明天 / 下周三 / 11月30日 / 28号),
 * parts of day (下午), clocks (五点半 / 17:30), school anchors (第三节下课 / 晚一 / 大课间 /
 * 返校前 / 下节物理课) and deadline markers (之前 / 截止 / 最晚). Anchors resolve through the
 * timetable and the campus dictionary; if an anchor is unknown it is reported, not guessed.
 */
import { anchorTime } from "./lexicon";
import type { Context, Field, Origin, Precision, Span, TimeValue, Unresolved } from "./types";

const CN: Record<string, number> = { "零": 0, "〇": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9 };
export function cnInt(t: string): number | null {
  const v = (t || "").trim();
  if (!v) return null;
  if (/^\d+$/.test(v)) return parseInt(v, 10);
  if (v.includes("十")) {
    const [l, r] = v.split("十");
    const tens = l ? cnInt(l) : 1, ones = r ? cnInt(r) : 0;
    return tens === null || ones === null ? null : tens * 10 + ones;
  }
  let n = 0;
  for (const c of v) { if (!(c in CN)) return null; n = n * 10 + CN[c]; }
  return n;
}
const NUM = "(?:\\d{1,2}|[零〇一二两三四五六七八九十]{1,3})";
const WD: Record<string, number> = { "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "日": 7, "天": 7, "末": 6 };

export const day0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const pad = (n: number) => String(n).padStart(2, "0");
export const isoLocal = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const at = (d: Date, hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m); };
const mondayOf = (d: Date) => addDays(day0(d), -((d.getDay() + 6) % 7));

type Tok = { s: number; e: number; kind: "date" | "part" | "clock" | "anchor" | "dl" | "range"; date?: Date; vague?: boolean; part?: string; h?: number; m?: number; hhmm?: string; origin?: Origin; anchorWeekday?: number; unresolved?: Unresolved; course?: string; until?: Date };

const PARTS = ["今天晚上", "今天下午", "今天上午", "凌晨", "早晨", "早上", "上午", "中午", "下午", "傍晚", "晚上", "夜里", "今晚", "明晚", "明早", "明晨", "晚间"];
const PART_PM = new Set(["下午", "傍晚", "晚上", "夜里", "今晚", "明晚", "今天晚上", "今天下午", "晚间"]);

function dateTokens(t: string, now: Date): Tok[] {
  const out: Tok[] = [];
  const today = day0(now);
  const push = (s: number, e: number, date: Date, extra: Partial<Tok> = {}) => { if (!out.some((o) => s < o.e && e > o.s)) out.push({ s, e, kind: "date", date, ...extra }); };
  for (const m of t.matchAll(/(下下(?:周|星期|礼拜)|下(?:个)?(?:周|星期|礼拜)|本(?:周|星期)|这(?:个)?(?:周|星期|礼拜)|(?:周|星期|礼拜))([一二三四五六日天末])/g)) {
    const pre = m[1];
    const wd = WD[m[2]];
    const mon = mondayOf(now);
    let d: Date;
    if (pre.startsWith("下下")) d = addDays(mon, 14 + wd - 1);
    else if (pre.startsWith("下")) d = addDays(mon, 7 + wd - 1);
    else if (pre.startsWith("本") || pre.startsWith("这")) d = addDays(mon, wd - 1);
    else { d = addDays(mon, wd - 1); if (d < today || (d.getTime() === today.getTime() && now.getHours() >= 17 && !/(今天|今晚)/.test(t))) d = addDays(d, 7); }
    push(m.index!, m.index! + m[0].length, d, m[2] === "末" ? { vague: true } : {});
  }
  for (const m of t.matchAll(/(大后天|后天|明天|明日|今天|今日)/g)) {
    const n = { "大后天": 3, "后天": 2, "明天": 1, "明日": 1, "今天": 0, "今日": 0 }[m[1]]!;
    push(m.index!, m.index! + m[0].length, addDays(today, n));
  }
  for (const m of t.matchAll(/(今晚|明晚|明早|明晨|今早)/g)) {
    const n = m[1].startsWith("明") ? 1 : 0;
    push(m.index!, m.index! + 1, addDays(today, n));
  }
  for (const m of t.matchAll(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})[日号]?/g)) {
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (d.getDate() === +m[3]) push(m.index!, m.index! + m[0].length, d);
  }
  for (const m of t.matchAll(new RegExp(`(${NUM})\\s*月\\s*(${NUM})\\s*[日号]?`, "g"))) {
    const mo = cnInt(m[1]), dd = cnInt(m[2]);
    if (!mo || !dd || mo > 12 || dd > 31) continue;
    let d = new Date(now.getFullYear(), mo - 1, dd);
    if (d < addDays(today, -60)) d = new Date(now.getFullYear() + 1, mo - 1, dd);
    push(m.index!, m.index! + m[0].length, d);
  }
  for (const m of t.matchAll(new RegExp(`(?<![\\d月/.\\-第])(${NUM})\\s*[号日](?![楼线\\d栋室])`, "g"))) {
    const dd = cnInt(m[1]);
    if (!dd || dd < 1 || dd > 31) continue;
    let d = new Date(now.getFullYear(), now.getMonth(), dd);
    if (d < today) d = new Date(now.getFullYear(), now.getMonth() + 1, dd);
    push(m.index!, m.index! + m[0].length, d);
  }
  for (const m of t.matchAll(/月底|月末/g)) push(m.index!, m.index! + 2, new Date(now.getFullYear(), now.getMonth() + 1, 0), { vague: true });
  for (const m of t.matchAll(/本周内|这周内|这周之内|本周之内/g)) push(m.index!, m.index! + m[0].length, addDays(mondayOf(now), 6), { vague: true });
  for (const m of t.matchAll(/(?<![上])下(?:个)?(?:周|星期)(?![一二三四五六日天末])/g)) push(m.index!, m.index! + m[0].length, addDays(mondayOf(now), 7), { vague: true });
  return out;
}

function clockTokens(t: string): Tok[] {
  const out: Tok[] = [];
  for (const m of t.matchAll(/(\d{1,2})\s*[:：]\s*(\d{2})/g)) out.push({ s: m.index!, e: m.index! + m[0].length, kind: "clock", h: +m[1], m: +m[2] });
  for (const m of t.matchAll(new RegExp(`(${NUM})\\s*[点时](?:\\s*(半|一刻|三刻|整|(${NUM})\\s*分?))?(?![钟头]?(?:以上|多))`, "g"))) {
    const s = m.index!;
    if (t[s - 1] === "第" || out.some((o) => s < o.e && s + m[0].length > o.s)) continue;
    const h = cnInt(m[1]);
    const mm = m[2] === "半" ? 30 : m[2] === "一刻" ? 15 : m[2] === "三刻" ? 45 : m[3] ? cnInt(m[3]) : 0;
    if (h === null || mm === null || h > 24 || mm > 59) continue;
    out.push({ s, e: s + m[0].length, kind: "clock", h, m: mm });
  }
  return out.filter((c) => c.h! <= 24 && c.m! < 60);
}

function anchorTokens(t: string, ctx: Context): Tok[] {
  const out: Tok[] = [];
  const S = ctx.schedule;
  const push = (tok: Tok) => { if (!out.some((o) => tok.s < o.e && tok.e > o.s)) out.push(tok); };
  // 第三节下课 / 第3节课前 / 第三节
  for (const m of t.matchAll(new RegExp(`第\\s*(${NUM})\\s*节(?:课)?\\s*(下课|上课|课前|课后|前|后|之前)?`, "g"))) {
    const n = cnInt(m[1]); const p = S.periods.find((x) => x.n === n);
    if (!p) continue;
    const end = m[2] === "下课" || m[2] === "课后" || m[2] === "后";
    push({ s: m.index!, e: m.index! + m[0].length, kind: "anchor", hhmm: end ? p.end : p.start, origin: "schedule" });
  }
  // 下节物理课 / 下次数学课 / 物理课前
  for (const m of t.matchAll(/(下节|下一节|下次|下堂)\s*([一-龥]{1,4}?)课/g)) {
    const subj = m[2];
    push({ s: m.index!, e: m.index! + m[0].length, kind: "anchor", course: subj, origin: "schedule" });
  }
  // dictionary time terms (晚一, 晚自习, 大课间, 返校 …), longest first
  for (const e of ctx.lexicon) {
    if (e.kind !== "time") continue;
    let i = t.indexOf(e.term);
    while (i >= 0) {
      const a = anchorTime(S, e.value);
      const tok: Tok = { s: i, e: i + e.term.length, kind: "anchor", origin: e.by === "mine" ? "lexicon" : "schedule" };
      if (a) { tok.hhmm = a.hhmm; tok.anchorWeekday = a.weekday; }
      else tok.unresolved = { term: e.term, span: { s: i, e: i + e.term.length, text: e.term }, hint: e.value === "return" ? "返校时间还没设置：在「作息」里填一次，以后都能用" : `「${e.term}」是几点？确认一次就记住` };
      push(tok);
      i = t.indexOf(e.term, i + e.term.length);
    }
  }
  return out;
}

function partTokens(t: string): Tok[] {
  const out: Tok[] = [];
  for (const p of PARTS) {
    let i = t.indexOf(p);
    while (i >= 0) { if (!out.some((o) => i < o.e && i + p.length > o.s)) out.push({ s: i, e: i + p.length, kind: "part", part: p }); i = t.indexOf(p, i + 1); }
  }
  return out;
}

const DL_RE = /(之前|以前|前(?=交|提交|上交|完成|发|报|$|[，。,；！\s])|截止|截至|最晚|不晚于|为止|前$)/g;

export type TimeHit = { field: Field<TimeValue>; span: Span; unresolved: Unresolved[] };

/** the time a clause talks about, or null. `from` lets callers read only part of a clause (改到 …). */
export function readTime(text: string, ctx: Context): TimeHit | null {
  const now = ctx.now;
  const toks = [...dateTokens(text, now), ...anchorTokens(text, ctx), ...clockTokens(text), ...partTokens(text)]
    .filter((x, i, a) => !a.some((y, j) => j !== i && y.s <= x.s && y.e >= x.e && (y.e - y.s) > (x.e - x.s)))
    .sort((a, b) => a.s - b.s);
  if (!toks.length) return null;
  // the first group of time tokens that sit together (gaps of at most 3 chars such as 「的」「 」「，」)
  const group: Tok[] = [toks[0]];
  for (let i = 1; i < toks.length; i++) {
    const gap = text.slice(group[group.length - 1].e, toks[i].s);
    if (gap.length <= 3 && !/[。；;\n]/.test(gap) && !/(改|到|至|延|推)/.test(gap) ) group.push(toks[i]); else break;
  }
  // a range 「三点到五点」 / 「周三到周五」
  let rangeEnd: Tok | null = null;
  const last = group[group.length - 1];
  const after = text.slice(last.e);
  const rg = /^\s*(?:到|至|-|—|~|～)\s*/.exec(after);
  if (rg) {
    const nxt = toks.find((x) => x.s === last.e + rg[0].length);
    if (nxt && (nxt.kind === "clock" || nxt.kind === "date")) rangeEnd = nxt;
  }
  const s = group[0].s, e = (rangeEnd ?? last).e;
  const unresolved: Unresolved[] = group.filter((g) => g.unresolved).map((g) => g.unresolved!);
  const date = group.find((g) => g.kind === "date");
  const part = group.find((g) => g.kind === "part");
  const clock = group.find((g) => g.kind === "clock");
  const anchor = group.find((g) => g.kind === "anchor");
  let origin: Origin = "explicit";
  let precision: Precision = "day";
  let day: Date | null = date?.date ?? null;
  let hhmm: string | null = null;
  if (clock) {
    let h = clock.h!;
    const p = part?.part ?? (date && /今晚|明晚/.test(text.slice(date.s, date.e + 1)) ? "晚上" : "");
    if (h < 12 && (PART_PM.has(p) || (p === "中午" && h < 3) || (anchor?.hhmm && +anchor.hhmm.slice(0, 2) >= 18))) h += 12;
    if (!p && h >= 1 && h <= 6 && /交|集合|开会|考|到|活动|训练|排练/.test(text)) h += 12; // 「五点集合」 at school means 17:00
    hhmm = `${pad(Math.min(h, 23))}:${pad(clock.m!)}`;
    precision = "minute";
  } else if (anchor) {
    if (anchor.course) {
      const hit = nextCourse(ctx, anchor.course, day);
      if (hit) { day = hit.day; hhmm = hit.hhmm; precision = "minute"; origin = "schedule"; }
      else unresolved.push({ term: text.slice(anchor.s, anchor.e), span: { s: anchor.s, e: anchor.e, text: text.slice(anchor.s, anchor.e) }, hint: `课表里没有「${anchor.course}」课` });
    } else if (anchor.hhmm) {
      hhmm = anchor.hhmm; precision = "minute"; origin = anchor.origin ?? "schedule";
      if (!day && anchor.anchorWeekday) { const mon = mondayOf(now); day = addDays(mon, anchor.anchorWeekday - 1); if (day < day0(now)) day = addDays(day, 7); }
    }
  } else if (part) {
    const H: Record<string, string> = { "凌晨": "06:00", "早晨": "07:00", "早上": "07:00", "今早": "07:00", "明早": "07:00", "明晨": "07:00", "上午": "08:00", "今天上午": "08:00", "中午": "12:00", "下午": "14:00", "今天下午": "14:00", "傍晚": "18:00", "晚上": "19:00", "今晚": "19:00", "明晚": "19:00", "今天晚上": "19:00", "夜里": "21:00", "晚间": "19:00" };
    hhmm = H[part.part!] ?? null; precision = "part";
    if (!day && /^今|^明/.test(part.part!)) day = addDays(day0(now), part.part!.startsWith("明") ? 1 : 0);
  }
  if (date?.vague) precision = "vague";
  if (!day) {
    if (!hhmm) return null;
    day = day0(now);
    if (at(day, hhmm) < now) day = addDays(day, 1);
  }
  // deadline marker right after the group, or 截止 / 最晚 just before it
  const tail = text.slice(e, e + 4), head = text.slice(Math.max(0, s - 4), s);
  const deadline = /^(?:\s*(?:之前|以前|前|为止|截止))/.test(tail) || /(截止|截至|最晚|不晚于|之前|前)(?:到|至|于)?\s*$/.test(head) || /^\s*(?:前交|内交|内完成)/.test(tail);
  let dlEnd = e;
  const dm = /^\s*(之前|以前|为止|截止|前)/.exec(tail);
  if (dm) dlEnd = e + dm[0].length;
  let start: Date;
  if (hhmm) start = at(day, hhmm);
  else { start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), deadline ? 23 : 0, deadline ? 59 : 0); }
  let end: string | null = null;
  if (rangeEnd) {
    if (rangeEnd.kind === "clock") {
      let eh = rangeEnd.h!;
      if (hhmm && +hhmm.slice(0, 2) >= 12 && eh < 12) eh += 12;
      const ed = new Date(start.getFullYear(), start.getMonth(), start.getDate(), eh, rangeEnd.m!);
      if (ed > start) end = isoLocal(ed);
    } else if (rangeEnd.date && rangeEnd.date > start) end = isoLocal(new Date(rangeEnd.date.getFullYear(), rangeEnd.date.getMonth(), rangeEnd.date.getDate(), 23, 59));
  }
  const label = text.slice(s, dlEnd).trim();
  void DL_RE;
  return {
    field: { value: { start: isoLocal(start), end, deadline, precision, label }, origin, evidence: { s, e: dlEnd, text: text.slice(s, dlEnd) } },
    span: { s, e: dlEnd, text: text.slice(s, dlEnd) },
    unresolved,
  };
}

/** the next lesson of a subject on or after a day (or now) */
function nextCourse(ctx: Context, subj: string, from: Date | null): { day: Date; hhmm: string } | null {
  const S = ctx.schedule;
  const base = from ?? ctx.now;
  for (let k = 0; k < 14; k++) {
    const d = addDays(day0(base), k);
    const wd = (d.getDay() + 6) % 7;
    const row = S.week[wd];
    if (!row) continue;
    for (let i = 0; i < row.length; i++) {
      if (!row[i] || !row[i].includes(subj)) continue;
      const p = S.periods[i];
      if (!p) continue;
      const t = at(d, p.start);
      if (from || t > ctx.now) return { day: d, hhmm: p.start };
    }
  }
  return null;
}

export const WEEKDAY_CN = "日一二三四五六";
export function fmtTime(v: TimeValue | null | undefined, now = new Date()): string {
  if (!v || !v.start) return "时间待确认";
  const d = new Date(v.start);
  const diff = Math.round((day0(d).getTime() - day0(now).getTime()) / 864e5);
  const W = WEEKDAY_CN[d.getDay()];
  const day = diff === 0 ? "今天" : diff === 1 ? "明天" : diff === 2 ? "后天" : diff > 2 && diff < 7 ? `周${W}` : `${d.getMonth() + 1}月${d.getDate()}日 周${W}`;
  const tm = v.precision === "minute" || v.precision === "part" ? ` ${pad(d.getHours())}:${pad(d.getMinutes())}` : "";
  const range = v.end ? `–${v.end.slice(11, 16)}` : "";
  return `${day}${tm}${range}${v.deadline ? " 前" : ""}${v.precision === "vague" ? "（大致）" : ""}`;
}
