/**
 * Round 5 · Semantic Boundary training data.
 *
 * Messages built from labelled units (one unit = one clause role: a new item, a detail of it, nothing to do,
 * a change, an exemption), then written the way people actually type in group chats: with commas, with
 * spaces only, with nothing at all between units, one unit per line, with slashes, plus signs, emoji and
 * "！！", with English words mixed in, colloquial tails, and line wraps or spaces inside a unit (which are
 * not boundaries). The label is where each unit starts, in characters of the final text.
 *
 * Written for this round from campus vocabulary (samples/train3.mjs pools) and new templates. Challenge
 * sets 4-A and 4-B and blind set 3 are not read here. (Run 1 of this file did copy about twenty short phrases from
 * 4-A/4-B into the templates by mistake; run 2 replaced them with new wording, checked by ml/overlap.mjs.)
 */
import { POOLS } from "./train3.mjs";
import { hand3 } from "./hand3.mjs";
import { hand4 } from "./hand4.mjs";

const { SUBJ, HW, EXAMS, EVENTS, DEADLINES, BRING, DAYS, CLOCK, PLACES, WHO, GROUPS, CHAT, NONE_INFO } = POOLS;
let seed = 5;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const maybe = (p) => rnd() < p;
const n1 = () => 1 + Math.floor(rnd() * 60);

const NUMCLOCK = ["7点20", "7:20", "6点50", "7点半", "8点", "12点", "12:30", "1点40", "4点半", "5点", "18:30", "19:00", "9点10分", "十点", "两点"];
const PART = ["早上", "上午", "中午", "下午", "晚上", "今晚", "明早", "放学后", "午休", "晚自习"];
const DAYX = [...DAYS, "今天", "今晚", "明早", "明晚", "周末", "下周", "这周五", "本周内"];
const TASKBITS = {
  语文: ["抄第四课生字", "背出师表", "默写古诗两首", "读后感八百字", "名著第三章读完", "作文订正"],
  数学: ["练习册写到P46", "卷子订正", "错题抄一遍", "课时练第12页", "导数大题三道", "课堂笔记整理一页"],
  英语: ["周报做前两版", "背U7词组", "完形一篇", "听力练两套", "作文誊抄", "阅读做ABCD四篇"],
  物理: ["实验报告补完", "电路图画三遍", "练习卷后半张", "错题本补好"],
  化学: ["元素周期表默一遍", "方程式默三遍", "周练订正", "滴定数据重算"],
  生物: ["遗传题十道", "课本思考题写本子上", "知识点过一遍"],
  历史: ["时间轴画完", "材料题两道", "提纲背熟"],
  地理: ["填图册第五页", "气候题订正", "区域图画一张"],
  政治: ["主观题背熟", "时政笔记一页", "框架图补全"],
  信息技术: ["代码提交到平台", "表格作业发邮箱"],
};
const EN_ITEM = [
  () => ["exam", `${pick(SUBJ)} quiz ${pick(DAYX)}`],
  () => ["deadline", `${pick(DAYX)} ddl ${pick(["交", "提交"])}${pick(DEADLINES)}`],
  () => ["homework", `${pick(SUBJ)}pre${pick(["准备一下", "下周轮到你们组", "PPT做好"])}`],
  () => ["homework", `PPT ${pick(DAYX)}前发我`],
  () => ["homework", `${pick(DAYX)}check ${pick(SUBJ)}作业`],
  () => ["bring", `${pick(DAYX)}带${pick(["iPad", "U盘", "耳机", "calculator"])}`],
  () => ["homework", `${pick(["English", "英语"])} essay ${pick(DAYX)}交`],
  () => ["event", `${pick(DAYX)}${pick(NUMCLOCK)} meeting ${pick(["在", "去"])}${pick(PLACES)}`],
];
const SUBJTASK = () => { const s = pick(SUBJ); return `${s}${maybe(0.25) ? pick(["作业", "这块", "的"]) : ""}${pick(TASKBITS[s])}`; };
const ITEM = [
  () => ["homework", SUBJTASK()],
  () => ["homework", SUBJTASK()],
  () => ["homework", `${pick(DAYX)}交${(() => { const s = pick(SUBJ); return s + pick(HW[s]); })()}`],
  () => ["homework", `${(() => { const s = pick(SUBJ); return s + pick(HW[s]); })()}${pick(DAYX)}${pick(["交", "检查", "收", "要交"])}`],
  () => ["notice", `${pick(DAYX)}${pick(NUMCLOCK)}${pick(["到校", "到班", "到齐", "返校", "进班"])}`],
  () => ["notice", `${pick(PART)}${pick(NUMCLOCK)}${pick(["到校", "到班"])}`],
  () => ["exam", `${pick(DAYX)}${maybe(0.5) ? pick(PART) : ""}${pick(SUBJ)}${pick(EXAMS)}`],
  () => ["exam", `${pick(SUBJ)}${pick(EXAMS)}考${pick(["第一章", "选修二第三节", "U1到U3", "P20-35"])}`],
  () => ["event", `${pick(DAYX)}${pick(CLOCK)}${pick(PLACES)}${pick(["集合", "开会", "排练", "训练"])}`],
  () => ["event", `${pick(PART)}${pick(["拍班级合影", "拍证件照", "大扫除", "开班会", "看电影"])}`],
  () => ["event", `${pick(["合影结束", "开完会", "考完", "吃完饭"])}接着到${pick(PLACES)}`],
  () => ["event", `${pick(GROUPS)}${pick(DAYX)}${pick(NUMCLOCK)}${pick(["集合", "训练", "开会"])}`],
  () => ["deadline", `${pick(DAYX)}${pick(["前", "之前", "以前"])}${pick(["交", "填", "提交"])}${pick(DEADLINES)}`],
  () => ["deadline", `${pick(DAYX)}缴纳${pick(["班费", "资料费", "保险费"])}${pick(["", "50元", "每人30"])}`],
  () => ["deadline", `${pick(DEADLINES)}${pick(["记得填一下哈", "今晚填完", "别忘了交"])}`],
  () => ["bring", `${pick(DAYX)}${pick(["带", "记得带", "都带上", "别忘带"])}${pick(BRING)}`],
  () => ["bring", `带${pick(BRING)}`],
  () => ["bring", `${pick(SUBJ)}课${pick(["带上", "准备好"])}${pick(["前天的卷子", "昨天的听力卷", "练习册", "课本"])}`],
  () => ["homework", `${pick(["观察记录", "错题", "摘抄", "周记"])}${pick(["今晚抽空弄完", "补齐", "明天补上"])}`],
  ...EN_ITEM,
];
const ATTACH = [
  () => `交给${pick(WHO)}`, () => `放${pick(["我桌上", "讲台上", "办公室门口"])}`, () => `${pick(["封面写名字", "写上学号", "用A4纸", "手写", "双面打印"])}`,
  () => `${pick(["三人合作一份", "每组一份", "一人一份"])}`, () => `${pick(["做单数题", "只写选择题", "不用抄题"])}`, () => `水杯先放座位上`,
  () => `${pick(["别迟到", "别落在家里", "别忘了", "准时到"])}`, () => `地点${pick(PLACES)}`, () => `在${pick(PLACES)}`, () => `${pick(["穿校服", "运动服上下一套", "戴红领巾"])}`,
  () => `${pick(["组长收齐", "课代表统一收", "小组长统一交"])}`, () => `${pick(["参考资料列在文末", "署名按贡献排"])}`, () => `${pick(DAYX)}${pick(["交", "收"])}`,
];
const NONE = [
  () => `${pick(BRING)}${pick(["这次免带", "不用带", "先别带"])}`, () => `${pick(SUBJ)}课本${pick(["这次免带", "不用带了"])}`, () => `上课看投影`,
  () => `这俩要分开交`, () => `别弄混`, () => `${pick(["哈哈哈", "😂", "笑死", "绝了", "好的", "收到", "辛苦了"])}`, () => pick(CHAT), () => pick(NONE_INFO),
  () => `校服费下周再说`, () => `${pick(["前天的实验没做完", "具体等通知", "时间还没定"])}`,
];
const EXEMPT = [
  () => `${pick(["提交过的", "已经交了的", "签过字的", "之前交过的"])}${pick(["这次免交", "可以忽略", "就算了", "无需再交一次"])}`,
  () => `${pick(GROUPS)}${pick(["不用参加", "可以不来", "不用交"])}`,
];
const CHANGES = [
  ["reschedule", () => `${pick(EVENTS)}${pick(["改到", "推迟到", "挪到"])}${pick(DAYX)}`],
  ["cancel", () => `${pick(EVENTS)}${pick(["取消", "不搞了", "不开了"])}`],
  ["cancel", () => `${pick(SUBJ)}${pick(EXAMS)}不考了`],
  ["retract", () => pick(["发错班了 当我没说", "刚才那条发错了", "上一条撤回", "忽略上面那条"])],
  ["amend", () => `${pick(EVENTS)}地点换到${pick(PLACES)}`],
];

/** one message as units */
function units() {
  const u = [];
  const add = (text, role, kind) => u.push(kind ? { text, role, kind } : { text, role });
  const r = rnd();
  if (r < 0.08) { add(pick(NONE)(), "none"); if (maybe(0.4)) add(pick(NONE)(), "none"); return u; }
  if (r < 0.16) { const [op, f] = pick(CHANGES); add(f(), op); if (maybe(0.4)) { const [k, t] = pick(ITEM)(); add(t, "item", k); } return u; }
  const n = 1 + (maybe(0.7) ? 1 : 0) + (maybe(0.4) ? 1 : 0) + (maybe(0.15) ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const [k, t] = pick(ITEM)(); add(t, "item", k);
    if (maybe(0.3)) add(pick(ATTACH)(), "attach");
    if (maybe(0.12)) add(pick(NONE)(), "none");
    if (maybe(0.06)) add(pick(EXEMPT)(), "exempt");
  }
  if (maybe(0.1)) add(pick(NONE)(), "none");
  return u;
}

const STYLES = ["punct", "space", "none", "newline", "slash", "symbol", "mixed", "orig"];
const SEP = {
  punct: () => pick(["，", "，", "；", "。", ",", "、"]),
  space: () => pick([" ", " ", "  ", "　"]),
  none: () => "",
  newline: () => pick(["\n", "\n", " \n"]),
  slash: () => pick(["/", " / ", "／"]),
  symbol: () => pick(["+", " + ", "！！", "!! ", "~", "～", "❗", "😂 ", "…", "～～ ", "👌"]),
};
const TAIL = ["哈", "哦", "啊", "～", "😂", "!!", "！", "嗷", "呀"];
/** units → { text, starts } in the given style. Inside a unit a space or a line wrap may appear (not a boundary). */
export function write(us, style) {
  let text = "";
  const starts = [], spans = [];
  us.forEach((x, i) => {
    let t = x.text;
    if (style !== "orig" && style !== "punct" && maybe(0.06)) { const k = 2 + Math.floor(rnd() * Math.max(1, t.length - 3)); if (/[一-龥]/.test(t[k - 1] ?? "") && /[一-龥]/.test(t[k] ?? "")) t = t.slice(0, k) + pick([" ", "\n"]) + t.slice(k); }
    if (style !== "orig" && maybe(0.08)) t += pick(TAIL);
    if (i) {
      const st = style === "mixed" ? pick(["punct", "space", "none", "newline", "slash", "symbol"]) : style === "orig" ? "punct" : style;
      text += SEP[st]();
      starts.push(text.length);
    }
    spans.push([text.length, text.length + t.length]);
    text += t;
  });
  return { text, starts, spans };
}

/** generated messages, each written in one style */
export function boundaryGenerated(n, s0 = 5) {
  seed = s0;
  const out = [];
  for (let i = 0; i < n; i++) {
    const us = units();
    const style = pick(["punct", "space", "space", "none", "none", "newline", "slash", "symbol", "mixed", "mixed"]);
    const w = write(us, style);
    out.push({ id: `b5-${s0}-${i}`, source: "b5", style, text: w.text, starts: w.starts, units: us.map((u, k) => ({ ...u, s: w.spans[k][0], e: w.spans[k][1] })) });
  }
  return out;
}

/** hand-written labelled messages, rewritten in other styles (clauses with two or more subjects in one gold clause are left out) */
const MULTI = new RegExp(`(${SUBJ.join("|")}).*(${SUBJ.join("|")})`);
export function boundaryHand(which, keep, styles, s0 = 55) {
  seed = s0;
  const out = [];
  const src = which === "hand3" ? hand3() : hand4();
  src.forEach((r, k) => {
    if (!keep(k) || r.clauses.length < 1 || r.clauses.some((c) => MULTI.test(c.text) && /\s/.test(c.text))) return;
    for (const style of styles) {
      let w;
      if (style === "orig") { // the message as written, with its own separators
        let pos = 0; const spans = r.clauses.map((c) => { const s = r.text.indexOf(c.text, pos); pos = s + c.text.length; return [s, pos]; });
        if (spans.some(([s]) => s < 0)) continue;
        w = { text: r.text, starts: spans.slice(1).map(([s]) => s), spans };
      } else w = write(r.clauses, style);
      out.push({ id: `${r.id}-${style}`, source: which, style, text: w.text, starts: w.starts, units: r.clauses.map((u, j) => ({ ...u, s: w.spans[j][0], e: w.spans[j][1] })) });
    }
  });
  return out;
}
export { STYLES };
