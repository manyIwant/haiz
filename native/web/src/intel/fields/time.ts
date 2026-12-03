import { cnInt, readTime } from "../time";
import type { Context, Span, TimeValue } from "../types";

export type RelativeRelation = "before" | "after" | "during" | "pending" | "until";
export type SemanticTime = {
  evidence: Span;
  type: "calendar" | "range" | "event-relative" | "pending" | "unresolved";
  relation: RelativeRelation | null;
  reference: string | null;
  knownDate: string | null;
  knownClock: string | null;
  knownEndDate?: string | null;
  knownEndClock?: string | null;
  uncertain: boolean;
  normalized: TimeValue | null;
};
const relationWords = {
  before: /(?:之前|以前|前|尚未开始)$/,
  after: /(?:之后|以后|过后|后|完了|完|散场|下课|结束|闭幕)$/,
  during: /(?:期间|的时候|时|当天|一刻|中间)$/,
  until: /(?:为止|截止)$/,
} as const;
const eventWord = /下课|上课|第[一二两三四五六七八九十\d]+节|运动会|晚自习|午休|早读|午饭|晚饭|广播|散场|熄灯|集合|领操|放学|老师|仪式|仪表|签到|点名|讲座|彩排|班会|食堂|巡查|开场|关门|开窗|进站|确认/;
const dateWord = /今[天晚早日]|明[天晚早日]|后天|昨天|周[一二三四五六日天末]|星期[一二三四五六日天]|[一二两三四五六七八九十\d]+月[一二两三四五六七八九十\d]+[号日]|\d{4}-\d\d-\d\d/;
const clockWord = /(?:[一二两三四五六七八九十\d]+[点时](?:[一二三四五六七八九十\d]+分|半)?|\d{1,2}[:：]\d{2})/;
const explicitPeriod = /(?:早[上晨]|明早|今早|上午|中午|下午|傍晚|晚上|晚间|今晚|明晚|凌晨)/;
const vagueSource = /^(?:等|待)(?:到|来|有)?(.+?)(?:再|才)?$/;

export function representTime(evidence: Span, ctx: Context): SemanticTime {
  const value = evidence.text.trim();
  const interval = /^(?:从)?(.+?)(?:到|至|—|～)(.+)$/.exec(value);
  if (interval&&(dateWord.test(interval[1])||clockWord.test(interval[1]))&&
      (dateWord.test(interval[2])||clockWord.test(interval[2]))) {
    const a=representTime({...evidence,text:interval[1]},ctx);
    const b=representTime({...evidence,text:interval[2]},ctx);
    return {...a,evidence,type:"range",knownEndDate:b.knownDate,knownEndClock:b.knownClock,
      uncertain:a.uncertain||b.uncertain,normalized:a.normalized?.start&&b.normalized?.start?
        {...a.normalized,end:b.normalized.start,label:value}:null};
  }
  const english = /\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i.exec(value);
  const englishClock = english ? `${String((+english[1]%12)+(english[3].toLowerCase()==="pm"?12:0)).padStart(2,"0")}:${english[2]??"00"}` : null;
  const parsed = readTime(english ? value.replace(english[0],englishClock!) : value, ctx);
  const start = parsed?.field.value.start ?? null;
  const pending = vagueSource.exec(value);
  const hasDate = dateWord.test(value);
  const hasClock = clockWord.test(value)||Boolean(englishClock);
  const relation = Object.entries(relationWords).find(([, match]) => match.test(value))?.[0] as RelativeRelation | undefined;
  const range = /到|至|—|～/.test(value) && Boolean(parsed?.field.value.end) && (hasDate||hasClock);
  const relative = Boolean(pending || (relation && (eventWord.test(value) || !hasDate && !hasClock)));
  const ref = pending?.[1] ?? (relative && relation && relation !== "pending"
    ? (value.replace(/(?:之前|以前|之前再|之后|以后|过后|前|后|期间|的时候|时|中间|为止)$/, "") || value) : null);
  // A school event is a constraint even when Core guesses a coarse time. Keep only explicit precision here.
  const rawHour = /([一二两三四五六七八九十\d]+)[点时]|(\d{1,2})[:：]/.exec(value);
  const explicitHour = rawHour?.[2] ? Number(rawHour[2]) : cnInt(rawHour?.[1]??"");
  const colonClock = /(?:^|\s|[\u4e00-\u9fff])(?:[01]\d|2[0-3])[:：][0-5]\d/.test(value);
  const approximateClock = /点多|点左右|时左右|点来钟/.test(value);
  const resolvableClock = hasClock && (explicitPeriod.test(value) || Boolean(englishClock) || colonClock ||
    (explicitHour??0)>=13) && !approximateClock;
  const explicitDate = hasDate && start ? start.split("T")[0] : null;
  const explicitClock = resolvableClock ? englishClock ?? start?.split("T")[1] ?? null : null;
  const normalized = !relative && parsed && (explicitDate || explicitClock)
    ? { ...parsed.field.value,
        start: explicitDate && explicitClock ? parsed.field.value.start : null,
        end: explicitDate && explicitClock && range ? parsed.field.value.end : null, label:value }
    : null;
  return { evidence, type: pending ? "pending" : relative ? "event-relative" : range ? "range" :
    explicitDate || explicitClock || approximateClock ? "calendar" : "unresolved", relation: pending ? "pending" : relation ?? null,
    reference: ref, knownDate: explicitDate, knownClock: explicitClock, uncertain: Boolean(relative || !explicitDate || !explicitClock), normalized };
}
