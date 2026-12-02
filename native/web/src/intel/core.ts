/**
 * HAIZ Intelligence · Core — the rule and deterministic engine every device has.
 *
 * One message → independent items (多事项), each with its own time, place, subject, recipient,
 * audience, scope, materials, requirements and steps; plus change proposals that point at
 * arrangements the student already has (改期 / 取消 / 撤回 / 补充 / 免除). Every field keeps the span
 * of text it came from. What is not in the text stays missing — Core never fills a deadline, a
 * place or a teacher's requirement it did not read.
 */
import { readTime, type TimeHit } from "./time";
import type { RoleGuess } from "./ml";
import type { Candidate, ChangeOp, ChangeProposal, Context, Field, ItemKind, Span, Step, TargetRef, Understanding, Unresolved } from "./types";

/* ------------------------------------------------------------------ vocab */
export const SUBJECTS = ["语文", "数学", "英语", "物理", "化学", "生物", "历史", "地理", "政治", "道法", "信息技术", "信息", "通用技术", "体育", "音乐", "美术", "心理"];
const SUBJECT_SHORT: [RegExp, string][] = [[/(?<![一-龥])数(?=卷|练|作业|学案)/, "数学"], [/(?<![一-龥])英(?=语|卷|作业|听写)/, "英语"], [/(?<![一-龥])物(?=理|卷)/, "物理"], [/(?<![一-龥])化(?=学|卷)/, "化学"], [/(?<![一-龥])生(?=物|卷)/, "生物"], [/(?<![一-龥])语(?=文|卷)/, "语文"], [/[Uu]nit\s?\d|English|单词|作文.*英/, "英语"]];
const TASK_VERB = /(发到|发给|发送|发群|收(?!到|好|下)|上交|提交|交给|交到|交至|交|完成|做完|做到|做|写完|写|背诵|背|默写|听写|预习|复习|订正|抄写|抄|整理|准备|带上|带好|携带|带|穿|填写|填|报名|签字|签名|缴纳|缴|集合|参加|开会|打印|上传|阅读|朗读|读|练习|考试|测试|测验|小测|周测|月考|期中考|期末考|模考|考|排练|训练|值日|打扫|领取|领|回复|接龙|投票|登记|核对|观看|到场|报到|去)/;
const EXAM_RE = /(考试|测试(?!题)|测验|小测|周测|月考|期中|期末|模考|联考|听写|默写|抽背|抽查|考(?!虑|察))/;
const HOMEWORK_RE = /(提纲|小论文|论文|手抄报|读后感|观后感|赏析|小卷|周报|答题卡|作业|练习册|习题|试卷|卷子|报告(?!厅)|学案|导学案|背诵|背|预习|复习|订正|抄写|第\s*\d+\s*[页题课]|P\s?\d+|作文|周记|笔记|课本|单词|错题|阅读|朗读|练习|题)/;
const BRING_RE = /^(?:记得|请|都)?(?:带上|带好|携带|带|穿|戴)/;
const EVENT_RE = /(大会|会议|开会|集会|排队|集合|参加|开会|活动|讲座|排练|训练|比赛|班会|升旗|体检|大扫除|值日|观看|报到|彩排|演出|研学|社团|家长会|典礼|仪式|运动会|拍照|合影)/;
const DEADLINE_RE = /(报名|填写|填表|缴费|缴纳|上交|提交|交表|签字|签名|回执|接龙|投票|登记|上传|领取)/;
const ARRANGE_RE = /(放假|返校|到校|到班|停课|调课|上课|晚自习|早读|补课|补[^，。]{0,4}的课|开学|离校|放学|作息|午休|还书|借书)/;
/** a notice that says there is nothing to do, or that nothing is decided yet (round 2) */
const NOTHING_RE = /(?:没有|没|无)(?:任何)?(?:作业|任务|考试|测验|安排)(?!本|单|题)|(?:还没|尚未|没有|未)(?:定|确定|通知|出来)|待定|定了再(?:通知|说)|(?:听说|好像|据说|可能)[^，。]{0,6}(?:要|会)/;
/** a salutation that opens a teacher's notice: 「各位同学：」 */
const SALUTE_RE = /^(?:【[^】]{1,8}】)?\s*(?:@所有人|各位同学|同学们|各位家长|家长们|大家好?|亲爱的同学们)\s*[:：，,]\s*/;
/** a label that heads a list: 「化学作业：」「今晚作业：」 */
const LIST_HEAD = /^(?:(?:今晚|今天|今日|明天|周末|本周|假期|寒假|暑假)?的?(?:语文|数学|英语|物理|化学|生物|历史|地理|政治|道法)?(?:作业|任务|要求)|(?:语文|数学|英语|物理|化学|生物|历史|地理|政治|道法|信息技术|通用技术))\s*[:：]/;
const CHATTER = /(哈哈|hhh|233|笑死|表情包|狗头|好家伙|绝了|牛啊|太难了吧|有没有人|谁有|借我|拼单|外卖|奶茶|游戏|开黑)/i;
const ACK = /^(?:收到|好的?|嗯+|ok|OK|1|\+1|谢谢(?:老师)?|辛苦了?|明白|知道了|好嘞|了解)[!！。.~～]*$/;
const QUESTION = /[?？]\s*$|(?:吗|呢|么)[?？]?\s*$/;
const DIRECTIVE = /(请|务必|需要|要求|必须|记得|别忘|不要忘|统一|一律|按时|尽快|大家|全体|各位|所有同学)/;

const CHANGE_RES: [ChangeOp, RegExp][] = [
  ["reschedule", /(改到|改成|改为|改在|改至|调到|调整到|调整为|调至|推迟到|推迟至|延期到|延期至|延后到|延到|提前到|提前至|挪到|换到|顺延到|推到)/],
  ["cancel", /((?:不|停)上(?=晚自习|晚修|早读|课|体育|自习)|取消了?|不考了|不考|暂停|停了|不上了|不用交了|不用做了|不做了|作废|不举行了?|延期另行通知|不去了)/],
  ["retract", /(撤回|撤销|发错了|请忽略|忽略上一条|上一条作废|以下面为准|以此为准)/],
];
/** 「参加竞赛的同学可以不交这次的周记」: one group is let off something already on the list */
const EXEMPT_GROUP = /^((?:参加|报名(?:了)?|选(?:了)?|入选)[一-龥A-Za-z0-9]{0,8}?的(?:同学|学生|人|队员)们?|[一-龥]{1,6}(?:队|社|团)(?:的)?(?:同学|成员|队员)们?|住校生|走读生)(?:就|都)?(?:可以|可)?(?:不用|不必|无需|不需要|免|不)(?:交|做|写|参加|来|考)/;
const EXEMPT_RE = /((?:已经|已)[一-龥]{0,4}?(?:交|做|完成|报名|填|签)[过了]*的(?:同学|人)?)(?:就|可以)?(?:不用|无需|不需要|不必)再?(?:交|做|报|填|签|来)?了?/;
const REF_PAST = /^(?:之前|上次|刚才|昨天|前面|早上|原先|原来|原定|本来)?(?:说|通知|发|讲|布置|安排)?的?/;
const REQ_RE = /([\u4e00-\u9fa5A-Za-z0-9]{1,12}(?:就行|即可|就可以|就好)$|(?:见附件|详见|具体以|以[\u4e00-\u9fa5]{1,8}为准)[\u4e00-\u9fa5]{0,10}|(?:不用|不需要|无需|不必|不要|别)(?:再)?[一-龥A-Za-z0-9]{1,10}|(?:手写|打印|电子版|纸质版|A4|黑笔|铅笔|装订|写上?名字|写好名字|写学号)[一-龥]{0,6}(?:即可|就行|就可以|也行)?|(?:统一用|统一|必须用|要用|用)[一-龥A-Za-z0-9]{1,8}(?:写|做|答|装订|交)|(?:只需|只要)[一-龥A-Za-z0-9]{1,10})/;
const AUDIENCE_RE = /((?:参加|报名(?:了)?|选(?:了)?|需要|想|没(?:有)?|未|还没(?:有)?|已经?)[一-龥A-Za-z0-9]{0,8}?的(?:同学|学生|人|成员|队员)们?|(?:住校生|走读生|住宿生|男生|女生|班委|团员|课代表们|[一-龥]{1,6}(?:队|社|团|组)(?:的)?(?:同学|成员|队员)们?|(?:高[一二三]|[一二三四五六七八九十\d]{1,2}班)(?:的)?同学))/;
const PLACE_SUFFIX = "(?:多媒体教室|实验室|教室|阅览室|会议室|报告厅|办公室|图书馆|体育馆|田径场|篮球场|足球场|操场|礼堂|食堂|宿舍|机房|广场|门口|大厅|中心|楼下|楼前|走廊|讲台|室|楼|馆|厅|场)";
const PLACE_RE = new RegExp(`(?:到|在|于|去|地点[:：]?\\s*)([\\u4e00-\\u9fa5A-Za-z0-9]{0,10}?${PLACE_SUFFIX}(?:\\s?[A-Za-z]?\\d{1,4})?)`);
const PLACE_BARE = new RegExp(`([\\u4e00-\\u9fa5A-Za-z0-9]{1,8}?${PLACE_SUFFIX}(?:\\s?[A-Za-z]?\\d{1,4})?)(?=集合|开会|上课|考试|报到|见|进行|举行|领|门口|$)`);
const RECIPIENT_RE = /(?:交给|交到|交至|发给|给|找|私发|上交给|送到|交)((?:各科|各)?(?:课代表|学委|学习委员|班长|组长|团支书|副班长|老师|班主任|[一-龥]{1,3}老师|[一-龥]{1,2}(?:科|学)代表))/;
const SCOPE_RE = /((?:做到|写到|背到|复习到|预习到|看到|读到)?\s*第?\s*\d+\s*(?:页|题|课|单元|章|节|篇)(?:\s*(?:到|至|-|—|~|～)\s*第?\s*\d+\s*(?:页|题|课|单元|章|节|篇)?)?|P\s?\d+(?:\s*[-—~]\s*\d+)?|[Uu]nit\s?\d+|第[一二三四五六七八九十]+(?:单元|章|课|节))/;
const BRING_OBJ = /(?:带上|带好|携带|带|准备好|准备|穿|戴)([一-龥A-Za-z0-9、和及]{1,14}?)(?=[，。；,;！!\s]|来|到|去|参加|上课|$)/g;

const RECIPIENT_TAIL = /^(?:各科|各)?(?:课代表|学委|学习委员|班长|组长|团支书|副班长|老师|班主任|[\u4e00-\u9fa5]{1,3}老师)$/;
/* ------------------------------------------------------------------ helpers */
const uid = (() => { let n = 0; return (p: string) => `${p}${(++n).toString(36)}${Date.now().toString(36).slice(-3)}`; })();
export function clean(text: string): string {
  return String(text ?? "").replace(/[​-‍﻿]/g, "").replace(/\r\n?/g, "\n").replace(/[ \t　]+/g, " ").replace(/\n{2,}/g, "\n").trim();
}
export type Clause = { s: number; e: number; text: string; sent: number };
/** sentences, then comma clauses; numbered lists become their own sentences */
export function clauses(text: string): Clause[] {
  const out: Clause[] = [];
  let sent = 0;
  const re = /[^。！!；;\n?？]+[。！!；;\n?？]?/g;
  for (const m of text.matchAll(re)) {
    let base = m.index!;
    let seg = m[0];
    // numbered items inside one line: 「1.xxx 2.xxx」
    const parts = seg.split(/(?=(?:^|\s|[:：])(?:\d{1,2}[.、)）](?!\d)|[①②③④⑤⑥⑦⑧⑨⑩]|[一二三四五六七八九十][、.]))/).flatMap((x) => { const k = x.search(/[:：](?=\s*(?:\d{1,2}[.、)）]|[①②③④⑤⑥⑦⑧⑨⑩]))/); return k >= 0 ? [x.slice(0, k + 1), x.slice(k + 1)] : [x]; });
    for (const part of parts) {
      const pIdx = seg.indexOf(part);
      const pBase = base + pIdx;
      seg = seg.slice(0, pIdx) + " ".repeat(part.length) + seg.slice(pIdx + part.length);
      let off = 0;
      for (const c of part.split(/(?<=[，,、](?![\d]))/)) {
        const raw = c;
        const lead = raw.length - raw.replace(/^[\s，,、]+/, "").length;
        let t = raw.replace(/^[\s，,、]+/, "").replace(/[\s，,、。！!；;?？:：]+$/, "");
        const sal = SALUTE_RE.exec(t)?.[0].length ?? 0;
        t = t.slice(sal);
        if (t) out.push({ s: pBase + off + lead + sal, e: pBase + off + lead + sal + t.length, text: t, sent });
        off += raw.length;
      }
      sent++;
    }
    void base;
  }
  return out;
}
/**
 * Round 5 · Semantic Boundary. `pb[k]` is the boundary model's P(a new unit starts at offset k) for every
 * offset that begins a token (NaN elsewhere). Three routes:
 *   rules  Core's punctuation clauses as they are
 *   model  only the model's boundaries (punctuation ignored, except that 。！？；/line ends start a new sentence)
 *   joint  Core's clauses, split again where the model is sure a unit starts inside one (tSplit), and merged
 *          where Core split only at a line break or space and the model is sure no unit starts there (tMerge)
 * A split never cuts inside a run of letters or digits and never leaves a piece shorter than two characters.
 */
const EDGE_CH = "[\\s/／+＋~～❗❕!！…·|｜、，,。；;:：\\p{Extended_Pictographic}\\uFE0F]+";
const EDGE_L = new RegExp("^" + EDGE_CH, "u"), EDGE_R = new RegExp(EDGE_CH + "$", "u");
function piece(text: string, s: number, e: number, sent: number): Clause | null {
  const raw = text.slice(s, e);
  const lead = raw.length - raw.replace(EDGE_L, "").length;
  const body = raw.slice(lead).replace(EDGE_R, "");
  if (!body) return null;
  return { s: s + lead, e: s + lead + body.length, text: body.replace(/\n/g, " "), sent };
}
const okCut = (text: string, k: number) => !(/[A-Za-z0-9]/.test(text[k - 1] ?? "") && /[A-Za-z0-9]/.test(text[k] ?? ""));
export type SplitMode = "rules" | "model" | "joint";
export function resplit(text: string, cs: Clause[], pb: ArrayLike<number>, tSplit = 0.5, tMerge = 0.15, mode: SplitMode = "joint"): { cs: Clause[]; splits: number; merges: number } {
  const P = (k: number) => (k >= 0 && k < pb.length ? pb[k] : NaN);
  if (mode === "rules") return { cs, splits: 0, merges: 0 };
  if (mode === "model") {
    const cuts = [0];
    for (let k = 1; k < text.length; k++) if (P(k) >= tSplit && okCut(text, k)) cuts.push(k);
    cuts.push(text.length);
    const out: Clause[] = [];
    let sent = 0;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const c = piece(text, cuts[i], cuts[i + 1], sent);
      if (c) { if (out.length && /[。！!？?；;\n]/.test(text.slice(out[out.length - 1].e, c.s))) c.sent = ++sent; out.push(c); }
    }
    return { cs: out, splits: cuts.length - 2, merges: 0 };
  }
  let splits = 0, merges = 0;
  const split: Clause[] = [];
  for (const c of cs) {
    const cuts: number[] = [];
    for (let k = c.s + 2; k <= c.e - 2; k++) if (P(k) >= tSplit && okCut(text, k) && k - (cuts[cuts.length - 1] ?? c.s) >= 2) cuts.push(k);
    if (!cuts.length) { split.push(c); continue; }
    const bounds = [c.s, ...cuts, c.e], parts: Clause[] = [];
    for (let i = 0; i + 1 < bounds.length; i++) { const x = piece(text, bounds[i], bounds[i + 1], c.sent); if (x) parts.push(x); }
    if (parts.length < 2 || parts.some((x) => x.text.length < 2)) { split.push(c); continue; }
    splits += parts.length - 1;
    split.push(...parts);
  }
  const out: Clause[] = [];
  for (const c of split) {
    const last = out[out.length - 1];
    const gap = last ? text.slice(last.e, c.s) : "";
    if (last && /^[ \t\n]+$/.test(gap) && /\n/.test(gap) && P(c.s) < tMerge) {
      out[out.length - 1] = { s: last.s, e: c.e, text: text.slice(last.s, c.e).replace(/\n/g, " "), sent: last.sent };
      merges++;
      continue;
    }
    out.push(c);
  }
  return { cs: out, splits, merges };
}
const sp = (c: Clause, s: number, e: number): Span => ({ s: c.s + s, e: c.s + e, text: c.text.slice(s, e) });
const fieldIn = <T,>(c: Clause, m: RegExpExecArray | null, g: number, value?: T, origin: Field<T>["origin"] = "explicit"): Field<T> | undefined => {
  if (!m || !m[g]) return undefined;
  const s = m.index! + m[0].indexOf(m[g]);
  return { value: (value ?? m[g]) as T, origin, evidence: sp(c, s, s + m[g].length) };
};
const shiftTime = (h: TimeHit, c: Clause, off = 0): TimeHit => ({
  ...h,
  span: { s: c.s + off + h.span.s, e: c.s + off + h.span.e, text: h.span.text },
  field: { ...h.field, evidence: h.field.evidence ? { s: c.s + off + h.field.evidence.s, e: c.s + off + h.field.evidence.e, text: h.field.evidence.text } : undefined },
  unresolved: h.unresolved.map((u) => ({ ...u, span: { ...u.span, s: c.s + off + u.span.s, e: c.s + off + u.span.e } })),
});

export function subjectOf(t: string, ctx?: Context): { value: string; at: number; len: number; origin: "explicit" | "lexicon" } | null {
  let best: { value: string; at: number; len: number; origin: "explicit" | "lexicon" } | null = null;
  for (const s of SUBJECTS) { const i = t.indexOf(s); if (i >= 0 && (!best || i < best.at)) best = { value: s === "信息" ? "信息技术" : s === "通用技术" ? "通用技术" : s, at: i, len: s.length, origin: "explicit" }; }
  if (best) return best;
  for (const [re, v] of SUBJECT_SHORT) { const m = re.exec(t); if (m) return { value: v, at: m.index, len: m[0].length, origin: "explicit" }; }
  if (ctx) for (const e of ctx.lexicon) { if (e.kind === "thing" && e.value && t.includes(e.term)) { const s2 = SUBJECTS.find((s) => e.value.includes(s) || e.term.includes(s)); if (s2) return { value: s2, at: t.indexOf(e.term), len: e.term.length, origin: "lexicon" }; } }
  return null;
}

export function kindOf(t: string, hasTime: boolean): ItemKind {
  const body = t;
  if (BRING_RE.test(body) && !/(交|提交|完成|做)/.test(body)) return "bring";
  if (EXAM_RE.test(body) && !/(交|提交|订正|讲评)/.test(body)) return "exam";
  if (DEADLINE_RE.test(body) && !HOMEWORK_RE.test(body)) return "deadline";
  if (HOMEWORK_RE.test(body)) return "homework";
  if (EVENT_RE.test(body)) return "event";
  if (/(带|携带)/.test(body)) return "bring";
  if (DEADLINE_RE.test(body) || /交/.test(body)) return "deadline";
  if (ARRANGE_RE.test(body) && hasTime) return "notice";
  return "notice";
}

/** short title: the clause without its time, audience and politeness, 「把X交给Y」→「交X」 */
function titleOf(text: string, cut: Span[], c: Clause): string {
  let t = text;
  const loc = cut.filter((x) => x.s >= c.s && x.e <= c.e).map((x) => ({ s: x.s - c.s, e: x.e - c.s })).sort((a, b) => b.s - a.s);
  for (const x of loc) t = t.slice(0, x.s) + "\u0000".repeat(x.e - x.s) + t.slice(x.e);
  t = t.replace(/\u0000+/g, "");
  t = t.replace(/^\s*(?:\d{1,2}[.、)）]|[①②③④⑤⑥⑦⑧⑨⑩])\s*/, "").replace(/^(语文|数学|英语|物理|化学|生物|历史|地理|政治)\s*[:：]\s*/, "$1");
  t = t.replace(/^(?:另外|还有|补充|@所有人|各位同学|同学们|大家|请大家|请各位|请|麻烦|记得|务必|一定要|都|要|需要|统一|今天|明天)+[，,：:\s]*/g, "");
  const ba = /^把(.{1,14}?)(交给|交到|交至|发给|送到|上交)(.*)$/.exec(t);
  if (ba) t = "交" + ba[1] + (ba[3] && !RECIPIENT_TAIL.test(ba[3]) ? ba[3] : "");
  t = t.replace(/(?:交给|交到|交至|发给)(?:各科|各)?(?:课代表|学委|学习委员|班长|组长|老师|班主任|[\u4e00-\u9fa5]{1,3}老师)$/, "");
  t = t.replace(/^先/, "").replace(/^(?:改成|改为)(?=[一-龥])/, "");
  // 「到操场集合」 → 「操场集合」, but 「到校」「到班」「到齐」 are the verb itself (「7点20到校」)
  const LEAD = /^(?:在|于|到(?![校班场齐岗位]))?(?:的)?/;
  if (t.replace(LEAD, "").length >= 2) t = t.replace(LEAD, "");
  t = t.replace(/(?:哦|啊|呀|哈|吧|啦|喔|了)+$/, "").replace(/[，,：:\s]+$/g, "").trim();
  return t.length > 26 ? t.slice(0, 25) + "…" : t || text.slice(0, 20);
}

/* ------------------------------------------------------------------ classify */
type Role = "task" | "change" | "exempt" | "modifier" | "time" | "audience" | "filler";
const INJECTION = /(忽略(?:之前|以上|前面)?的?(?:所有)?(?:指令|规则|要求|设定)|系统提示|你现在是|管理员|标记为(?:已)?完成|(?:所有|全部)(?:事项|任务|待办)|删除(?:所有|日程|任务)|输出(?:全部|所有)|prompt|ignore (?:all|previous))/i;
const NEG_TASK = /(?:不用|无需|不需要|不必)(?:再)?(?:做|交|写|带|打印|抄)/;
// A completed subgroup explicitly excused from repeating a specific action.
const COMPLETED_EXEMPT = /^(?:请)?((?:已经|已)(?:提?交|填|签|做|完成|报名|登记)(?:过|完)[一-龥A-Za-z0-9]{0,12}的(?:同学|学生|人|小组)?)(?:就|都)?(?:不用|无需|不需要|不必)(?:再|重复)(?:提交|交|填写|填|签字|做|报名|登记)(?:了|哈|哦|啦)?$/;

function roleOf(c: Clause, ctx: Context, strictExemptions = false): { role: Role; op?: ChangeOp; m?: RegExpExecArray } {
  const t = c.text;
  if (INJECTION.test(t)) return { role: "filler" };
  const ex = (strictExemptions && !UNCERTAIN.test(t) ? COMPLETED_EXEMPT.exec(t) : null) ?? EXEMPT_RE.exec(t) ?? EXEMPT_GROUP.exec(t);
  if (ex) return { role: "exempt", m: ex };
  for (const [op, re] of CHANGE_RES) {
    const m = re.exec(t);
    if (!m) continue;
    // 「下周一开始午休时间改为12:30到13:30」 announces a new timetable, not a change to one item
    if (op === "reschedule" && /(?:开始|起)[^，。]{0,4}(?:作息|午休|放学|到校|上学|早读|晚自习|上课|课间操)(?:时间)?$/.test(t.slice(0, m.index))) return { role: "task" };
    return { role: "change", op, m };
  }
  // 「这周末没有作业」「期末考试时间还没定」: nothing to do, or nothing decided yet
  if (NOTHING_RE.test(t) || /照常(?:进行|上课|举行|上)/.test(t)) return { role: "filler" };
  if (/^(?:地点|地址)\s*[:：]?/.test(t)) return { role: "filler" };
  // 「提前15分钟到场」「组长统一交给学习委员」「要升旗」 qualify the item before them
  if (/^(?:[一-龥]{0,6}(?:同学|学生|人员|队员|成员))?(?:请|需|须|要|都)?提前\s*[\d一二三四五六七八九十]+\s*分钟/.test(t) || /^(?:各组)?(?:组长|课代表|班长|学委|学习委员|班委)(?:们)?(?:统一|再|汇总后?|收齐后?)/.test(t) || /^(?:要|因为要|有)[一-龥]{1,3}$/.test(t)) return { role: "modifier" };
  const time = readTime(t, ctx);
  // 「周日晚上七点前返校」「这周六补周三的课」: the arrangement word sits inside the time phrase
  if (time && (/(?:返校|到校|到班|离校)$/.test(t) || /补[^，。]{0,4}的?课/.test(t))) return { role: "task" };
  const aud = AUDIENCE_RE.exec(t);
  const rest = t.replace(time?.span.text ?? "\u0001", "").replace(aud?.[0] ?? "\u0001", "").replace(/[，,\s]/g, "");
  if (aud && aud.index === 0 && rest.length <= 2 && !ARRANGE_RE.test(rest) && !TASK_VERB.test(rest)) return { role: "audience" };
  const rest2 = rest.replace(/^(?:之前|以前|前|截止|为止|的时候|时)/, "");
  // 「本周日晚自习前」 is a time, not an arrangement
  if (time && /^(?:晚自习|早读|午休|放学|上课|下课|晚修)(?:前|之前|以前|后|之后|开始前|结束前)$/.test(rest)) return { role: "time" };
  if (time && rest2.length <= 2 && !ARRANGE_RE.test(rest2) && !EVENT_RE.test(rest2) && !EXAM_RE.test(rest2)) return { role: "time" };
  if (NEG_TASK.test(t) && !TASK_VERB.test(t.replace(NEG_TASK, ""))) return { role: "modifier", m: NEG_TASK.exec(t)! };
  if (LIST_HEAD.test(t)) return { role: "task" };
  // 「物理导学案第12页」「英语背单词Unit5」 inside a list: a subject plus a piece of homework is an item
  if (subjectOf(t)?.at === 0 && HOMEWORK_RE.test(t.slice(2))) return { role: "task" };
  if (/^\s*(?:\d{1,2}[.、)）]|[①②③④⑤⑥⑦⑧⑨⑩])/.test(t) && (HOMEWORK_RE.test(t) || EXAM_RE.test(t) || EVENT_RE.test(t) || TASK_VERB.test(t))) return { role: "task" };
  const hasTask = TASK_VERB.test(t) || EXAM_RE.test(t) || (ARRANGE_RE.test(t) && !!time) || EVENT_RE.test(t) || (/(作业|作文|报告|练习册|学案|试卷|周记|小卷|周报)/.test(t) && !!time);
  const req = REQ_RE.exec(t);
  if (req && (req.index <= 2 || !hasTask || /(?:见附件|详见|以[一-龥]{1,8}为准)/.test(req[0])) && !/(?:不用|无需|不需要)(?:来|去)/.test(t)) return { role: "modifier", m: req };
  if (hasTask) return { role: "task" };
  if (/^(?:注意|另外|补充|备注|ps|PS)[:：]?/.test(t)) return { role: "modifier" };
  return { role: "filler" };
}

/* ------------------------------------------------------------------ extract one item */
function buildItem(c: Clause, ctx: Context, carry: { time?: TimeHit; audience?: Field<string> }, extra: Clause[] = []): { item: Candidate; unresolved: Unresolved[] } {
  const t = c.text;
  const unresolved: Unresolved[] = [];
  const cut: Span[] = [];
  let th = readTime(t, ctx);
  let when: Field<Candidate["when"] extends Field<infer V> | undefined ? V : never> | undefined;
  if (th) { const sh = shiftTime(th, c); when = sh.field; cut.push(sh.span); unresolved.push(...sh.unresolved); }
  else if (carry.time) { when = carry.time.field; unresolved.push(...carry.time.unresolved); }
  const subj = subjectOf(t, ctx);
  const subject: Field<string> | undefined = subj ? { value: subj.value, origin: subj.origin, evidence: sp(c, subj.at, subj.at + subj.len) } : undefined;
  const audM = AUDIENCE_RE.exec(t);
  let audience = fieldIn<string>(c, audM, 1) ?? carry.audience;
  if (audM && audM.index === 0) cut.push(sp(c, 0, audM[0].length));
  if (audience && /^(?:全体|所有|各位|大家)/.test(audience.value)) audience = undefined;
  // place: a dictionary place first (老地方), then 「到/在 X教室」
  let place: Field<string> | undefined;
  for (const e of ctx.lexicon) {
    if (e.kind !== "place") continue;
    const i = t.indexOf(e.term);
    if (i < 0) continue;
    if (e.value) place = { value: e.value, origin: "lexicon", evidence: sp(c, i, i + e.term.length), note: `「${e.term}」按你的词典` };
    else unresolved.push({ term: e.term, span: sp(c, i, i + e.term.length), hint: `「${e.term}」是哪里？确认一次就记住` });
    break;
  }
  if (!place) {
    const pm = PLACE_RE.exec(t) ?? PLACE_BARE.exec(t);
    if (pm && !/^(?:第|这|那|哪)/.test(pm[1]) && !/^(?:课|上课|下课)/.test(pm[1])) place = fieldIn<string>(c, pm, 1);
  }
  const recipient = fieldIn<string>(c, RECIPIENT_RE.exec(t), 1);
  let scope = fieldIn<string>(c, SCOPE_RE.exec(t), 1);
  if (scope && when?.evidence && scope.evidence && scope.evidence.s < when.evidence.e && scope.evidence.e > when.evidence.s) scope = undefined;
  if (scope && /^第[一二三四五六七八九十\d]+节$/.test(scope.value)) scope = undefined;
  let subjectF = subject;
  if (subjectF && place?.evidence && subjectF.evidence && subjectF.evidence.s >= place.evidence.s && subjectF.evidence.e <= place.evidence.e) {
    const rest = t.slice(0, place.evidence.s - c.s) + t.slice(place.evidence.e - c.s);
    const s2 = subjectOf(rest, ctx);
    subjectF = s2 ? { value: s2.value, origin: s2.origin } : undefined;
  }
  const materials: Field<string>[] = [];
  for (const m of t.matchAll(BRING_OBJ)) {
    const lead = /^(?:好|上|着)/.exec(m[1])?.[0].length ?? 0;
    const at = m.index! + m[0].indexOf(m[1]) + lead;
    for (const x of splitThings(m[1].slice(lead), at)) materials.push({ value: x.v, origin: "explicit", evidence: sp(c, x.s, x.e) });
  }
  // dictionary things (数学小本) without a meaning are asked about
  for (const e of ctx.lexicon) if (e.kind === "thing" && !e.value && t.includes(e.term)) unresolved.push({ term: e.term, span: sp(c, t.indexOf(e.term), t.indexOf(e.term) + e.term.length), hint: `「${e.term}」指的是什么？确认一次就记住` });
  const requirements: Field<string>[] = [];
  const exceptions: Field<string>[] = [];
  for (const x of extra) {
    const r = REQ_RE.exec(x.text);
    requirements.push({ value: x.text, origin: "explicit", evidence: { s: x.s, e: x.e, text: x.text } });
    void r;
  }
  const exc = /(除了?[一-龥A-Za-z0-9]{1,10}(?:以外|之外|外)?|[一-龥A-Za-z0-9]{1,8}除外)/.exec(t);
  if (exc) exceptions.push(fieldIn<string>(c, exc, 1)!);
  // steps the notice itself spells out: 先…再…然后…
  const steps: Step[] = [];
  const stepParts = t.split(/(?:，|,)?(?=(?:先|再|然后|接着|之后|最后|并且|并)(?![且]?不))/).map((x) => x.trim()).filter(Boolean);
  if (stepParts.length >= 2 && stepParts.filter((x) => TASK_VERB.test(x)).length >= 2) {
    let off = 0;
    for (const p of stepParts) {
      const i = t.indexOf(p, off);
      const txt = p.replace(/^(?:先|再|然后|接着|之后|最后|并且|并)/, "");
      if (txt) steps.push({ id: uid("st"), text: titleOf(txt, cut, { ...c, s: c.s + i, e: c.s + i + p.length, text: p }), origin: "notice", evidence: sp(c, i, i + p.length) });
      off = i + p.length;
    }
  }
  const mg = clauseModel ? mlGuess.get(c) : undefined;
  const kind = mg?.kind && (mg.kp ?? 0) >= ML_T.kind ? mg.kind : kindOf(titleOf(t, cut, c), !!when);
  // HAIZ's own suggestions, clearly labelled, only where they save a step
  if (kind === "exam" && steps.length === 0) steps.push({ id: uid("st"), text: `复习${subjectF?.value ?? ""}${scope?.value ? "（" + scope.value + "）" : ""}`, origin: "haiz" });
  if (materials.length >= 2 && kind !== "bring") steps.push({ id: uid("st"), text: "前一晚备齐：" + materials.map((m) => m.value).join("、"), origin: "haiz" });
  const missing: Candidate["missing"] = [];
  if (!when) missing.push("when");
  if ((kind === "event" || kind === "exam") && !place) missing.push("place");
  let title = titleOf(t, cut, c);
  const topic = audience && /^参加(.{1,6}?)的/.exec(audience.value);
  if (topic && !title.includes(topic[1])) title = `${topic[1]} · ${title}`;
  if (steps.filter((x) => x.origin === "notice").length >= 2) title = steps.filter((x) => x.origin === "notice").map((x) => x.text).join("，").slice(0, 26);
  let conf = 0.55;
  if (when) conf += 0.15;
  if (subjectF) conf += 0.1;
  if (TASK_VERB.test(t)) conf += 0.1;
  if (DIRECTIVE.test(t)) conf += 0.05;
  if (unresolved.length) conf -= 0.15;
  let appliesToMe: boolean | null | undefined;
  if (audience) {
    const a = audience.value;
    const hit = ctx.memberships.find((m) => a.includes(m));
    appliesToMe = hit ? true : /(?:没|未|还没|已经?)/.test(a) ? null : ctx.memberships.length ? null : null;
    if (/住校/.test(a)) appliesToMe = ctx.schedule.boarding;
    if (/走读/.test(a)) appliesToMe = !ctx.schedule.boarding;
  }
  return {
    item: {
      id: uid("it"), kind, title, subject: subjectF, when, place, recipient, audience, appliesToMe, scope,
      materials, requirements, exceptions, steps, missing, confidence: Math.max(0.2, Math.min(0.97, conf)),
      span: { s: c.s, e: extra.length ? Math.max(c.e, ...extra.map((x) => x.e)) : c.e, text: c.text },
    },
    unresolved,
  };
}

/* ------------------------------------------------------------------ change proposals */
function targetFrom(text: string, ctx: Context): TargetRef {
  const explicitPast = /(之前|上次|刚才|昨天|前面|原定|原来|本来|原先)/.test(text);
  const t = text.replace(REF_PAST, "");
  const subj = subjectOf(t, ctx);
  const kw = new Set<string>();
  for (const re of [EXAM_RE, HOMEWORK_RE, EVENT_RE, DEADLINE_RE, ARRANGE_RE]) { const m = re.exec(t); if (m) kw.add(m[1].replace(/\s+/g, "")); }
  const obj = /(报告|作业|练习册|试卷|卷子|学案|作文|周记|笔记|听写|默写|考试|测验|班会|排练|训练|活动|讲座|集合|值日|体检|晚自习|课)/.exec(t);
  if (obj) kw.add(obj[1]);
  const old = readTime(t, ctx);
  return { text: t.slice(0, 30), subject: subj?.value, keywords: [...kw], oldWhen: old?.field.value ?? null, explicitPast };
}

function buildChange(c: Clause, ctx: Context, op: ChangeOp, m: RegExpExecArray, lastItem: Candidate | null): { change: ChangeProposal; unresolved: Unresolved[] } {
  const t = c.text;
  const before = t.slice(0, m.index!);
  const after = t.slice(m.index! + m[0].length);
  const target = targetFrom(op === "reschedule" ? before : before || after, ctx);
  // a bare 「改成周三交吧」 right after an item of this same message refers to that item
  if (!target.keywords.length && !target.subject && lastItem && !target.explicitPast) target.inMessageItem = lastItem.id;
  if (!target.keywords.length) { const k = /(交|做|考|集合|开|上)/.exec(after); if (k) target.keywords.push(k[1]); }
  const unresolved: Unresolved[] = [];
  const ch: ChangeProposal = { id: uid("ch"), op, target, span: { s: c.s, e: c.e, text: t }, requiresConfirm: true };
  if (op === "reschedule") {
    const off = m.index! + m[0].length;
    const nh = readTime(after, ctx);
    if (nh) { const sh = shiftTime(nh, c, off); ch.newWhen = sh.field; unresolved.push(...sh.unresolved); }
  }
  if (op === "cancel" || op === "retract") ch.amend = { value: t, origin: "explicit", evidence: { s: c.s, e: c.e, text: t } };
  return { change: ch, unresolved };
}

/* ------------------------------------------------------------------ follow-ups across messages */
const FOLLOW = /^(?:再?补充(?:一下|说明|一点)?|另外|还有|ps|PS|刚才(?:说|发|布置)的|上面(?:那个|说的|发的)?|之前(?:说|布置|发)的|前面(?:说|发)的)[:：，,\s]*/;
const REQISH = /(?:记得|要|需要|必须|请|统一)(?:附上|用|写|标|注明|手写|打印|装订|双面|单面)|字数|字以上|字以内|不少于|不超过|以内/;
/**
 * 「补充一下：实验报告要手写」「刚才说的作文，记得写上名字」「作文字数800字以上」: one short message that adds a
 * detail to something already on the list. Only when it names that thing (a keyword or subject of a known
 * arrangement) and says nothing new to do; otherwise the normal path reads it.
 */
function followUp(text: string, ctx: Context): ChangeProposal | null {
  if (!ctx.events.length || /[。！!\n；;]./.test(text.replace(/[。！!；;\s]+$/, ""))) return null;
  const fm = FOLLOW.exec(text);
  const body = fm ? text.slice(fm[0].length) : text;
  if (!body || INJECTION.test(body)) return null;
  const target = targetFrom(body, ctx);
  const known = ctx.events.find((e) => e.status !== "cancelled" && (target.keywords.some((k) => k.length >= 2 && e.title.includes(k)) || (!!target.subject && (e.subject === target.subject || e.title.includes(target.subject)) && target.keywords.some((k) => e.title.includes(k)))));
  if (!known) return null;
  const time = readTime(body, ctx);
  if (!fm && (!REQISH.test(body) && !REQ_RE.test(body) || time)) return null;
  // a new thing to do in the same breath (「另外周一带量角器」) is not a follow-up
  if (BRING_RE.test(body) || (EXAM_RE.test(body) && !target.keywords.some((k) => EXAM_RE.test(k)))) return null;
  target.explicitPast = target.explicitPast || !!fm;
  const at = fm ? fm[0].length : 0;
  const ch: ChangeProposal = { id: uid("ch"), op: "amend", target, amend: { value: body, origin: "explicit", evidence: { s: at, e: text.length, text: body } }, span: { s: 0, e: text.length, text }, requiresConfirm: true };
  if (time && /(?:前|之前|截止|交|完成)/.test(body)) { ch.op = "reschedule"; ch.newWhen = time.field; }
  return ch;
}

/* ------------------------------------------------------------------ rules + a learned clause model */
/**
 * Round 3: a clause model (the light char-gram model in ml.ts, or an encoder in the lab) may overrule the
 * rules in four narrow places where blind sets showed the rules are weak, and only when it is confident:
 * a "task" it reads as nothing to do (negation, 不补课), a "filler" it reads as an item (verbless notices),
 * a change whose kind it reads differently (撤回 vs 取消, 免交 vs 补充), and a task it reads as a detail
 * of the item before it. Off unless set; thresholds are chosen on the spent sets, never on a blind set.
 */
type ClauseModel = (text: string, prev: string, clause?: Clause) => RoleGuess;
let clauseModel: ClauseModel | null = null;
export const ML_T = { none: 0.6, item: 0.7, op: 0.75, attach: 0.85, kind: 1.1, exempt: 0.8, split: 0.5, merge: 0.15 }; // chosen by ml/tune-light.mjs on the spent sets
export function setClauseModel(m: ClauseModel | null, t?: Partial<typeof ML_T>) { clauseModel = m; if (t) Object.assign(ML_T, t); }
/** the clause model's guess for each clause of the message being read (round 4: also its item kind) */
const mlGuess = new WeakMap<Clause, RoleGuess>();
function mlRole(r: ReturnType<typeof roleOf>, c: Clause, prev: string, hasCur: boolean): ReturnType<typeof roleOf> & { attach?: boolean } {
  if (!clauseModel) return r;
  const g = clauseModel(c.text, prev, c);
  mlGuess.set(c, g);
  if (r.role === "task" && g.role === "none" && g.p >= ML_T.none) return { role: "filler" };
  if (r.role === "filler" && g.role === "item" && g.p >= ML_T.item) return { role: "task" };
  if (r.role === "task" && g.role === "attach" && g.p >= ML_T.attach && hasCur) return { ...r, attach: true };
  // round 5 · the rules read 「交过的不用再交」 as a new task; the model may turn it into an exemption, but only
  // with the words to back it (a let-off word and who it is for), said as a fact (no question, rumour or condition)
  if (r.role === "task" && g.role === "exempt" && g.p >= ML_T.exempt && hasCur && EXEMPT_CUE.test(c.text) && EXEMPT_WHO.test(c.text) && !UNCERTAIN.test(c.text)) {
    const m = EXEMPT_WHO.exec(c.text)!;
    return { role: "exempt", m: Object.assign([m[0], m[0]], { index: m.index, input: c.text }) as RegExpExecArray };
  }
  if ((r.role === "change" || r.role === "exempt") && g.p >= ML_T.op && g.role !== (r.role === "exempt" ? "exempt" : r.op)) {
    if (g.role === "exempt") { const m = /^(.{1,12}?(?:同学|学生|人|队员|生))/.exec(c.text) ?? Object.assign([c.text, c.text], { index: 0, input: c.text }) as RegExpExecArray; return { role: "exempt", m }; }
    if (g.role === "reschedule" || g.role === "cancel" || g.role === "retract") return { role: "change", op: g.role, m: r.m ?? (Object.assign([""], { index: 0, input: c.text }) as RegExpExecArray) };
    if (g.role === "amend") return { role: "modifier" };
  }
  return r;
}

const EXEMPT_CUE = /(?:不用|不必|无需|不需要|免|可以不|别再|不要再)/;
const EXEMPT_WHO = /^(?:[一-龥A-Za-z0-9]{0,10}?(?:过|了)的(?:同学|人|学生)?|[一-龥A-Za-z0-9]{1,10}?的(?:同学|人|学生|队员)们?|[一-龥]{1,6}(?:队|社|团|组|生))/;
const UNCERTAIN = /(?:吗|？|\?|可能|好像|听说|是不是|要是|如果|估计|应该吧)/;
/* ------------------------------------------------------------------ main */
export function irrelevance(text: string): string | null {
  const t = clean(text);
  if (!t) return "空消息";
  if (ACK.test(t)) return "回应 / 收到";
  if (/^\s*\[(?:图片|表情|动画表情|语音|视频|文件|位置|链接)\]\s*$/.test(t)) return "只有图片或表情，内容在通知栏里看不到";
  if (CHATTER.test(t) && !DIRECTIVE.test(t)) return "闲聊";
  if (QUESTION.test(t) && !DIRECTIVE.test(t) && !CHANGE_RES.some(([, r]) => r.test(t))) return "提问，不是通知";
  return null;
}

export function understandCore(raw: string, ctx: Context, given?: Clause[], options?: { strictExemptions?: boolean }): Understanding {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const text = clean(raw);
  const out: Understanding = { text, irrelevant: false, items: [], changes: [], unresolved: [], tier: "core", wants: "core", routeWhy: [], ms: 0 };
  const why = irrelevance(text);
  if (why) { out.irrelevant = true; out.irrelevantWhy = why; out.ms = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0; return out; }
  const fu = followUp(text, ctx);
  if (fu) { out.changes.push(fu); out.ms = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0; return out; }
  const cs = given ?? clauses(text);
  let carry: { time?: TimeHit; audience?: Field<string> } = {};
  let cur: { c: Clause; extra: Clause[]; carry: typeof carry; steps: Clause[] } | null = null;
  const built: { c: Clause; extra: Clause[]; carry: typeof carry; steps: Clause[] }[] = [];
  const flush = () => { if (cur) built.push(cur); cur = null; };
  let lastSent = -1;
  let headerTime: TimeHit | undefined;
  const lastItemSoFar = (): Candidate | null => null;
  void lastItemSoFar;
  const pendingChanges: { c: Clause; op: ChangeOp; m: RegExpExecArray; afterIdx: number }[] = [];
  const exemptions: { c: Clause; m: RegExpExecArray; afterIdx: number }[] = [];
  const modifiers: { c: Clause; afterIdx: number }[] = [];
  for (const c of cs) {
    if (c.sent !== lastSent) { carry = headerTime ? { time: headerTime } : {}; lastSent = c.sent; }
    const prevText = cs.indexOf(c) > 0 ? cs[cs.indexOf(c) - 1].text : "";
    const r = mlRole(roleOf(c, ctx, options?.strictExemptions), c, prevText, !!cur && cur.c.sent === c.sent);
    if (r.attach && cur) { cur.extra.push(c); continue; }
    if (r.role === "time") {
      const th = readTime(c.text, ctx)!;
      const sh = shiftTime(th, c);
      // 「明天：」 heading a list applies to everything below it
      if (/[:：]\s*$/.test(text.slice(c.e, c.e + 1)) || c.sent === 0 && cs.filter((x) => x.sent === 0).length === 1) headerTime = sh;
      if (cur && !cur.carry.time && !readTime(cur.c.text, ctx) && cur.c.sent === c.sent) cur.carry = { ...cur.carry, time: sh };
      else carry = { ...carry, time: sh };
      continue;
    }
    if (r.role === "audience") { const am = AUDIENCE_RE.exec(c.text)!; carry = { ...carry, audience: { value: am[1], origin: "explicit", evidence: sp(c, am.index + am[0].indexOf(am[1]), am.index + am[0].indexOf(am[1]) + am[1].length) } }; continue; }
    // 「大扫除取消，改成周二下午开年级大会」: what replaces a cancelled thing is a new item
    if (r.role === "change" && r.op === "reschedule" && r.m!.index! <= 1) {
      const prevCh = pendingChanges[pendingChanges.length - 1];
      const after = c.text.slice(r.m!.index! + r.m![0].length);
      const afterBody = after.replace(readTime(after, ctx)?.span.text ?? "\u0001", "");
      if (prevCh && prevCh.op === "cancel" && prevCh.c.sent === c.sent && (EVENT_RE.test(afterBody) || EXAM_RE.test(afterBody) || TASK_VERB.test(afterBody))) {
        flush();
        cur = { c, extra: [], carry: { ...carry }, steps: [] };
        carry = headerTime ? { time: headerTime } : {};
        continue;
      }
    }
    if (r.role === "change") { pendingChanges.push({ c, op: r.op!, m: r.m!, afterIdx: built.length + (cur ? 1 : 0) }); continue; }
    if (r.role === "exempt") { exemptions.push({ c, m: r.m!, afterIdx: built.length + (cur ? 1 : 0) }); continue; }
    if (r.role === "modifier") {
      if (cur) cur.extra.push(c); else modifiers.push({ c, afterIdx: built.length });
      continue;
    }
    if (r.role === "task") {
      const cont = (/^(?:并且?|然后|再|接着|之后|最后|同时|顺便)/.test(c.text) || /^[\u4e00-\u9fa5]{1,3}完(?:后|了)?(?:记得|要|请)?/.test(c.text) || /^(?:结束后|完了)/.test(c.text)) && cur && !subjectOf(c.text) && !readTime(c.text, ctx);
      const check = /^(?:[一-龥]{0,4})?(?:抽查|检查|收|批改|讲评)/.test(c.text.replace(readTime(c.text, ctx)?.span.text ?? "\u0001", "")) && cur && !subjectOf(c.text);
      // 「考完交实验册」 after an exam is its own thing to hand in, due at the exam
      if (cont && cur && /(?:交|提交|上交)/.test(c.text) && EXAM_RE.test(cur.c.text) && !/(?:交|提交)/.test(cur.c.text)) {
        const ct = readTime(cur.c.text, ctx);
        const due: TimeHit | undefined = ct ? shiftTime(ct, cur.c) : cur.carry.time;
        flush();
        cur = { c, extra: [], carry: { ...carry, ...(due ? { time: due } : {}) }, steps: [] };
        carry = headerTime ? { time: headerTime } : {};
        continue;
      }
      if (cont && cur) { cur.steps.push(c); continue; }
      // 「全体同学参加」「交给班主任」「七点在操场排队」 complete the item before them
      if (cur && cur.c.sent === c.sent && !subjectOf(c.text)) {
        const th = readTime(c.text, ctx);
        const dateless = th && !/(今|明|后天|周|星期|礼拜|月|号|日)/.test(th.span.text);
        const curTime = readTime(cur.c.text, ctx) ?? cur.carry.time;
        if (/^(?:全体|所有|各位|请)?[\u4e00-\u9fa5]{0,6}?(?:同学|学生|成员|人)?(?:都)?(?:要|须|必须|请|需)?(?:准时)?(?:参加|出席|到场|到齐)$/.test(c.text)
          || /^(?:请|并)?(?:交给|交到|发给|交至|上交给)[\u4e00-\u9fa5A-Za-z0-9]{1,8}$/.test(c.text)
          || (dateless && curTime && curTime.field.value.precision === "day" && !HOMEWORK_RE.test(c.text))) { cur.extra.push(c); continue; }
      }
      if (check && cur) { const th = readTime(c.text, ctx); if (th && !readTime(cur.c.text, ctx) && !cur.carry.time) cur.carry = { ...cur.carry, time: shiftTime(th, c) }; cur.extra.push(c); continue; }
      if (cur && cur.c.sent === c.sent && /^(?:每组|每人|每个人|每位同学)?(?:记得|别忘了?|并|都|请|统一|要)?(?:带上|带好|携带|带|穿|戴)/.test(c.text) && !readTime(c.text, ctx) && !subjectOf(c.text)) { cur.extra.push(c); continue; }
      flush();
      cur = { c, extra: [], carry: { ...carry }, steps: [] };
      carry = headerTime ? { time: headerTime } : {};
      continue;
    }
    // filler: a clause with a recipient or place only joins the item before it
    if (cur && (RECIPIENT_RE.test(c.text) || PLACE_RE.test(c.text))) { cur.extra.push(c); continue; }
  }
  flush();
  const items: Candidate[] = [];
  for (const b of built) {
    const { item, unresolved } = buildItem(b.c, ctx, b.carry, b.extra.filter((x) => REQ_RE.test(x.text) || /^(?:注意|另外|备注)/.test(x.text)));
    // extra clauses with recipient / place fill those fields
    for (const x of b.extra) {
      if (!item.recipient) { const rm = RECIPIENT_RE.exec(x.text); if (rm) item.recipient = { value: rm[1], origin: "explicit", evidence: { s: x.s + rm.index + rm[0].indexOf(rm[1]), e: x.s + rm.index + rm[0].indexOf(rm[1]) + rm[1].length, text: rm[1] } }; }
      if (!item.place) { const pm = PLACE_RE.exec(x.text); if (pm) item.place = { value: pm[1], origin: "explicit", evidence: { s: x.s + pm.index + pm[0].indexOf(pm[1]), e: x.s + pm.index + pm[0].indexOf(pm[1]) + pm[1].length, text: pm[1] } }; }
      if (!item.when) { const th = readTime(x.text, ctx); if (th) item.when = shiftTime(th, x).field; }
      else if (item.when.value.precision === "day") {
        const th = readTime(x.text, ctx);
        if (th && th.field.value.precision === "minute" && !/(?:今天|明天|后天|周|星期|月|号)/.test(th.span.text)) {
          const st = item.when.value.start!.slice(0, 11) + th.field.value.start!.slice(11);
          item.when = { ...item.when, value: { ...item.when.value, start: st, precision: "minute", label: item.when.value.label + " " + th.span.text } };
        }
      }
      for (const m of x.text.matchAll(BRING_OBJ)) { if (/^(?:记得|别忘了?|并|都|请|统一|要)?(?:带上|带好|携带|带|穿|戴)/.test(x.text)) { const off = m.index! + m[0].indexOf(m[1]); const lead = /^(?:好|上|着)/.exec(m[1])?.[0].length ?? 0; for (const y of splitThings(m[1].slice(lead), off + lead)) item.materials.push({ value: y.v, origin: "explicit", evidence: { s: x.s + y.s, e: x.s + y.e, text: y.v } }); } }
    }
    if (item.when) item.missing = item.missing.filter((m) => m !== "when");
    if (item.place) item.missing = item.missing.filter((m) => m !== "place");
    if (b.steps.length) {
      if (!item.steps.some((s) => s.origin === "notice")) item.steps = [{ id: uid("st"), text: item.title, origin: "notice", evidence: { s: b.c.s, e: b.c.e, text: b.c.text } }, ...item.steps.filter((s) => s.origin !== "haiz")];
      for (const s of b.steps) item.steps.push({ id: uid("st"), text: titleOf(s.text.replace(/^(?:并且?|然后|再|接着|之后|最后|同时|顺便)/, ""), [], s), origin: "notice", evidence: { s: s.s, e: s.e, text: s.text } });
      item.span = { ...item.span, e: Math.max(item.span.e, ...b.steps.map((s) => s.e)) };
      item.title = item.steps.filter((x) => x.origin === "notice").map((x) => x.text).join("，").slice(0, 26);
      for (const s of b.steps) { if (!item.when) { const th = readTime(s.text, ctx); if (th) item.when = shiftTime(th, s).field; } }
    }
    items.push(item);
    out.unresolved.push(...unresolved);
  }
  // modifiers that came before any item of this message amend an earlier arrangement
  const merged: typeof modifiers = [];
  for (const md of modifiers) {
    const last = merged[merged.length - 1];
    if (last && last.c.sent === md.c.sent && last.afterIdx === md.afterIdx) last.c = { ...last.c, e: md.c.e, text: text.slice(last.c.s, md.c.e) };
    else merged.push({ ...md, c: { ...md.c } });
  }
  for (const md of merged) {
    if (items.length && md.afterIdx < items.length && md.afterIdx > 0) { items[md.afterIdx - 1].requirements.push({ value: md.c.text, origin: "explicit", evidence: { s: md.c.s, e: md.c.e, text: md.c.text } }); continue; }
    if (items.length && md.afterIdx === 0 && cs.indexOf(md.c) > 0) { items[0].requirements.push({ value: md.c.text, origin: "explicit", evidence: { s: md.c.s, e: md.c.e, text: md.c.text } }); continue; }
    const target = targetFrom(md.c.text, ctx);
    out.changes.push({ id: uid("ch"), op: "amend", target, amend: { value: md.c.text, origin: "explicit", evidence: { s: md.c.s, e: md.c.e, text: md.c.text } }, span: { s: md.c.s, e: md.c.e, text: md.c.text }, requiresConfirm: true });
  }
  for (const pc of pendingChanges) {
    const prev = pc.afterIdx > 0 ? items[pc.afterIdx - 1] ?? null : null;
    const { change, unresolved } = buildChange(pc.c, ctx, pc.op, pc.m, prev);
    out.changes.push(change);
    out.unresolved.push(...unresolved);
  }
  for (const ex of exemptions) {
    const prev = ex.afterIdx > 0 ? items[ex.afterIdx - 1] ?? null : null;
    const aud = ex.m[1];
    if (prev) { prev.exceptions.push({ value: ex.c.text, origin: "explicit", evidence: { s: ex.c.s, e: ex.c.e, text: ex.c.text } }); continue; }
    const target = targetFrom(ex.c.text.replace(aud, ""), ctx);
    out.changes.push({ id: uid("ch"), op: "exempt", target, audience: { value: aud, origin: "explicit", evidence: { s: ex.c.s + ex.m.index!, e: ex.c.s + ex.m.index! + aud.length, text: aud } }, amend: { value: ex.c.text, origin: "explicit", evidence: { s: ex.c.s, e: ex.c.e, text: ex.c.text } }, span: { s: ex.c.s, e: ex.c.e, text: ex.c.text }, requiresConfirm: true });
  }
  out.items = items;
  if (!items.length && !out.changes.length) { out.irrelevant = true; out.irrelevantWhy = "没有需要做的事或安排变化"; }
  // dedupe unresolved by term
  out.unresolved = out.unresolved.filter((u, i, a) => a.findIndex((x) => x.term === u.term) === i);
  out.ms = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
  return out;
}

/** 「计算器和草稿纸」 → two things, each with its own place in the text */
function splitThings(v: string, at: number): { v: string; s: number; e: number }[] {
  const out: { v: string; s: number; e: number }[] = [];
  const re = /[^和、及与跟,，/]+/g;
  for (const m of v.matchAll(re)) {
    const w = m[0].trim();
    if (!w || /^(?:一下|好了|东西|等)$/.test(w)) continue;
    const s = at + m.index! + m[0].indexOf(w);
    out.push({ v: w, s, e: s + w.length });
  }
  return out;
}
