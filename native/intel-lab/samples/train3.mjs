/**
 * Round-3 training data for the HAIZ models: clause-level labels.
 *
 * Every record is one message split into clauses, each with a role:
 *   item     starts a new thing to do (an item boundary)
 *   attach   belongs to the item before it (recipient, place, requirement, a thing to bring for it, a check)
 *   none     nothing to do (chatter, negation, undecided, information, greetings)
 *   reschedule | cancel | retract | amend | exempt   a change to something already on the list
 *
 * Two sources:
 *   1. generated(): templates over campus vocabulary, written for this round from scenarios that are not
 *      in blind set 3 (blind set 3 was sealed first and is never read while writing this file);
 *   2. aligned(): the earlier labelled sets (dev, test, blind 1, blind 2 — all spent), with clause roles
 *      derived from their message-level gold by alignment (see alignedSamples()).
 * Blind set 3 is not imported here.
 */
let seed = 20261129;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const maybe = (p) => rnd() < p;

const SUBJ = ["语文", "数学", "英语", "物理", "化学", "生物", "历史", "地理", "政治", "信息技术"];
const HW = { 语文: ["阅读理解两篇", "文言文翻译", "作文提纲", "古文背诵", "名著读书笔记", "字词抄写"], 数学: ["练习卷", "导数专题", "课时作业", "错题整理", "函数练习", "压轴题三道"], 英语: ["阅读七选五", "单词默写本", "语法填空", "作文一篇", "听力训练", "课文背诵"], 物理: ["实验报告", "电学练习", "课后习题", "力学专题卷", "导学案"], 化学: ["方程式默写", "实验报告", "有机练习", "周练卷"], 生物: ["遗传题", "知识点整理", "周练", "课本习题"], 历史: ["材料题", "时间轴", "复习提纲", "小论文"], 地理: ["地图填图", "区域练习", "气候题"], 政治: ["时政笔记", "主观题", "知识框架"], 信息技术: ["编程作业", "表格作业"] };
const EXAMS = ["小测", "周测", "单元测试", "月考", "听写", "默写", "测验", "随堂测"];
const EVENTS = ["班会", "年级会", "主题讲座", "篮球赛", "合唱比赛", "演讲比赛", "大扫除", "义卖活动", "志愿服务", "团课", "升旗", "研学出发", "排练", "训练", "社团招新", "成人礼彩排", "家长座谈"];
const DEADLINES = ["报名表", "回执", "缴费", "志愿者报名", "选课", "体检表", "安全承诺书", "信息登记", "问卷", "照片采集"];
const BRING = ["计算器", "直尺和圆规", "2B铅笔", "运动鞋", "校服", "水杯", "笔记本电脑", "雨伞", "身份证", "学生证", "美术工具", "耳机", "草稿纸", "实验服"];
const DAYS = ["明天", "后天", "周一", "周二", "周三", "周四", "周五", "下周一", "下周二", "下周三", "这周日", "周六"];
const CLOCK = ["早上七点", "上午八点", "上午九点半", "中午十二点半", "下午两点", "下午三点十分", "下午四点半", "晚上七点", "晚自习前", "第二节课", "放学后", "7:30", "14:00", "16:40"];
const PLACES = ["301教室", "物理实验室", "操场", "体育馆", "报告厅", "多功能厅", "图书馆三楼", "行政楼会议室", "音乐教室", "机房", "校门口", "食堂二楼", "艺术楼", "篮球场"];
const WHO = ["课代表", "学习委员", "班长", "组长", "生活委员", "团支书", "班主任", "张老师", "李老师"];
const GROUPS = ["篮球队", "合唱团", "舞蹈队", "学生会", "广播站", "文学社", "住校生", "走读生", "男生", "女生", "参加竞赛的同学", "报名了志愿者的同学", "高二全体"];
const CHAT = ["哈哈哈哈", "今天好冷啊", "有人一起去食堂吗", "谁看到我的耳机了", "老师好", "收到", "好的老师", "谢谢老师", "明天考什么来着？", "这题怎么做啊", "晚安", "笑死我了", "周末去哪玩", "冲冲冲", "辛苦了", "外卖到了吗", "今天的晚霞好漂亮", "求物理答案", "生日快乐！", "下雨了记得带伞哈"];
const NONE_INFO = ["这周没有作业", "周末不布置作业", "明天不用带书", "体育课不用穿校服", "考试时间还没定", "具体安排等通知", "听说下周要月考", "月考可能延后，还不确定", "这次不排名", "早读照常", "今天的课照常上", "下周的安排还在商量", "暂时不用交", "不用打印", "大家辛苦了", "祝大家周末愉快", "注意保暖", "天气转凉注意加衣", "成绩已经出来了", "上周的作业讲完了"];
const GREET = ["各位同学：", "同学们好，", "@所有人", "【通知】", "【温馨提示】", "各位家长、同学：", "大家注意，"];

const D = () => pick(DAYS), T = () => pick(CLOCK), P = () => pick(PLACES), W = () => pick(WHO), G = () => pick(GROUPS);

/** one clause per role, in many shapes */
/** [kind, template]: kinds follow the gold conventions of the labelled sets (集合 event, 返校 notice, 背/预习 homework) */
const ITEM = [
  () => { const s = pick(SUBJ); return ["homework", `${D()}交${s}${pick(HW[s])}`]; },
  () => { const s = pick(SUBJ); return ["homework", `${s}：${pick(HW[s])}`]; },
  () => { const s = pick(SUBJ); return ["exam", `${D()}${maybe(0.5) ? T() : ""}${s}${pick(EXAMS)}`]; },
  () => ["event", `${D()}${T()}在${P()}${pick(["开", "举行", "进行", "参加"])}${pick(EVENTS)}`],
  () => ["deadline", `${D()}之前${pick(["交", "填好", "提交", "上交"])}${pick(DEADLINES)}`],
  () => ["bring", `${D()}记得带${pick(BRING)}`],
  () => ["event", `${G()}${D()}${T()}到${P()}集合`],
  () => ["deadline", `请${pick(["大家", "各位同学", "同学们"])}${D()}前完成${pick(DEADLINES)}`],
  () => { const s = pick(SUBJ); return ["homework", `${s}${pick(HW[s])}${D()}检查`]; },
  () => ["event", `${G()}${D()}${T()}${pick(["训练", "排练", "集训", "开会"])}`],
  () => ["notice", `${D()}${T()}${pick(["返校", "到校", "到班"])}`],
  () => ["notice", `${D()}起${pick(["执行冬季作息", "晚自习延长半小时", "午休改为一小时", "早读提前十分钟"])}`],
  () => { const e = pick(["期中考试", "模拟考", "联考", "体检", "消防演练", "运动会"]); return [/考/.test(e) ? "exam" : "event", `${D()}${pick(["全天", "上午", "下午"])}${e}`]; },
  () => { const s = pick(SUBJ); return ["homework", `把${s}${pick(HW[s])}交给${W()}`]; },
  () => ["event", `${D()}${T()}${pick(["观看", "收看"])}${pick(["安全教育直播", "开学典礼回放", "防溺水视频"])}`],
  () => ["homework", `今晚${pick(["背", "复习", "预习", "完成"])}${pick(["第三单元", "课文第二段", "单词表", "第五章"])}`],
];
const ATTACH = [
  () => `交给${W()}`, () => `交到${P()}`, () => `地点在${P()}`, () => `在${P()}`,
  () => `${pick(["要", "请", "务必"])}${pick(["手写", "用A4纸", "写上班级姓名", "按学号排好", "装订好", "双面打印"])}`,
  () => `${pick(["不少于", "不超过"])}${pick(["800字", "两页", "五分钟", "三张"])}`, () => `${pick(["记得", "请"])}带${pick(BRING)}`,
  () => `${W()}统一收齐`, () => `提前${pick(["十", "十五", "5", "20"])}分钟到场`, () => `考场安排见附件`, () => `具体以${pick(["教务处", "年级"])}通知为准`,
  () => `范围是第${pick(["一", "二", "三", "四"])}章`, () => `${pick(["写", "做", "背"])}完${pick(["拍照", "签字"])}`, () => `${D()}抽查`,
  () => `迟到的按缺勤算`, () => `逾期不收`, () => `每组${pick(["两", "三", "四"])}人`, () => `穿校服`, () => `不得携带手机`,
];
const CHANGE = {
  reschedule: [(x) => `${x}${pick(["改到", "推迟到", "延期到", "提前到", "调整到", "挪到"])}${D()}`, (x) => `${x}时间改为${T()}`, (x) => `原定${D()}的${x}改在${D()}`],
  cancel: [(x) => `${x}${pick(["取消", "取消了", "暂停", "不举行了", "不考了"])}`, (x) => `${D()}的${x}${pick(["取消", "暂停一次"])}`, (x) => `${x}${pick(["不用交了", "不做了"])}`],
  retract: [() => pick(["刚才那条发错了，请忽略", "上一条撤回", "发错群了，大家忽略", "以上通知作废，以下面为准", "刚刚的消息撤销"])],
  amend: [(x) => `补充一下：${x}${pick(["要手写", "用黑笔", "附上过程", "写上名字"])}`, (x) => `刚才说的${x}，${pick(["交电子版就行", "做一面就可以", "不用抄题"])}`, (x) => `${x}${pick(["地点换到", "改在"])}${P()}`, (x) => `另外，${x}${pick(["要带学生证", "要穿校服", "不要迟到"])}`],
  exempt: [(x) => `${pick(["已经交过的同学", "参加竞赛的同学", "校队同学", "请假的同学"])}${pick(["不用", "可以不", "无需"])}${pick(["交", "参加", "做"])}${x}`],
};
export const POOLS = { SUBJ, HW, EXAMS, EVENTS, DEADLINES, BRING, DAYS, CLOCK, PLACES, WHO, GROUPS, CHAT, NONE_INFO, GREET };
export { CHANGE, ITEM, ATTACH };
const THINGS = () => { const s = pick(SUBJ); return pick([`${s}${pick(EXAMS)}`, `${s}${pick(HW[s])}`, pick(EVENTS), pick(DEADLINES)]); };

function message() {
  const r = rnd(), cl = [];
  const add = (text, role, kind) => cl.push(kind ? { text, role, kind } : { text, role });
  if (r < 0.14) { add(pick(CHAT), "none"); if (maybe(0.2)) add(pick(CHAT), "none"); }
  else if (r < 0.26) { add(pick(NONE_INFO), "none"); if (maybe(0.3)) add(pick(["好好休息", "大家放松", "定了再说", "等通知"]), "none"); }
  else if (r < 0.40) { const op = pick(["reschedule", "reschedule", "cancel", "cancel", "retract", "amend", "amend", "exempt"]); add(pick(CHANGE[op])(THINGS()), op); if (op === "cancel" && maybe(0.4)) { const [k, t] = pick(ITEM)(); add(`改成${t}`, "item", k); } else if (maybe(0.25)) { const [k, t] = pick(ITEM)(); add(t, "item", k); } }
  else {
    if (maybe(0.15)) add(pick(GREET).replace(/[：:，,]$/, ""), "none");
    const n = 1 + (maybe(0.45) ? 1 : 0) + (maybe(0.2) ? 1 : 0);
    for (let i = 0; i < n; i++) { const [k, t] = pick(ITEM)(); add(t, "item", k); if (maybe(0.45)) add(pick(ATTACH)(), "attach"); }
    if (maybe(0.12)) add(pick(NONE_INFO), "none");
  }
  return cl;
}

export function generatedTrain(n = 2400, s0 = 20261129) {
  seed = s0;
  const out = [];
  for (let i = 0; i < n; i++) {
    const cl = message();
    const sep = pick(["，", "，", "；", "。", "\n"]);
    out.push({ id: `${s0 === 20261129 ? "t" : "u" + s0 + "-"}${i}`, source: "generated", text: cl.map((c) => c.text).join(sep), clauses: cl });
  }
  return out;
}

/**
 * Clause roles for the earlier, spent sets, derived from their message-level gold. A clause that holds
 * a gold item key not seen yet starts an item; a clause with a change cue takes the gold change op; an
 * irrelevant message is all none; the rest of a message with items attaches to the item before it.
 * Noisy by construction; it is training data only.
 */
export function alignedFrom(samples, clauses) {
  const CUE = /(改到|改成|改为|改在|推迟|延期|提前到|调到|挪到|取消|暂停|不考|不举行|作废|撤回|撤销|发错|忽略|不用|无需|可以不|补充|另外|刚才说的|换到)/;
  return samples.map((s) => {
    const cs = clauses(s.text).map((c) => c.text);
    const items = s.gold.irrelevant ? [] : (s.gold.items ?? []).map((g) => g[1]);
    const kinds = s.gold.irrelevant ? [] : (s.gold.items ?? []).map((g) => g[0]);
    const ops = s.gold.irrelevant ? [] : (s.gold.changes ?? []).map((g) => g[0]);
    let seen = false, opi = 0;
    const out = cs.map((t) => {
      if (s.gold.irrelevant) return { text: t, role: "none" };
      const k = items.findIndex((key) => key && t.includes(key));
      if (k >= 0) { items[k] = null; seen = true; return { text: t, role: "item", kind: kinds[k] }; }
      if (opi < ops.length && CUE.test(t)) return { text: t, role: ops[opi++] };
      return { text: t, role: seen ? "attach" : (ops.length && opi < ops.length ? ops[opi++] : "none") };
    });
    return { id: s.id, source: "aligned", text: s.text, clauses: out };
  });
}
