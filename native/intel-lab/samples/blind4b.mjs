/**
 * Blind 4-B · 语言表达鲁棒性专项测试 (written by the project owner, not by the training-data author; received
 * 2026-11-30 04:34 UTC). 8 groups × 5 wordings of the same content. Texts are verbatim: punctuation, spaces,
 * line breaks, emoji and full-width characters kept as given.
 *
 * Protocol (from the owner): each message is run on its own, changes start from the same preset state, Core alone
 * and Core + the shipped HAIZ clause model (exp.3, frozen) are both run, nothing is tuned against this set, the
 * gold is used only for scoring, and 4-B is scored separately from the main blind set.
 *
 * Time base: the owner's protocol says to inherit Blind 4-A's; 4-A has not reached this thread, so a fixed school
 * evening is used and stated in the report: Monday 2026-11-30 20:00 (明天 = Tue 12-01, 周五 = Fri 12-04).
 *
 * Gold units: each unit is one thing the student must see. `any` lists words of which at least one must appear in an
 * item's title, materials or source span for the item to count for that unit; `max` is how many items may match it
 * (B01: 「明天带练习册和报纸」 may be one item or two). An item that matches no unit is an extra.
 */
export const NOW = "2026-11-30T20:00";
const V = (g, texts) => texts.map((text, i) => ({ id: `${g}-${i + 1}`, group: g, variant: i + 1, text }));
export const GROUPS = {
  B01: { title: "多个物品与独立作业", gold: { units: [
    { name: "带练习册和报纸", any: ["练习册", "报纸"], all: ["练习册", "报纸"], kinds: ["bring"], date: "2026-12-01", max: 2 },
    { name: "周五交物理实验报告", any: ["实验报告"], kinds: ["deadline", "homework"], date: "2026-12-04", deadline: true }] } },
  B02: { title: "多学科作业拆分", gold: { units: [
    { name: "数学练习册23页", any: ["数学", "23", "练习册"], kinds: ["homework"], date: null },
    { name: "英语第三单元单词", any: ["英语", "单词", "unit", "U3"], kinds: ["homework"], date: null },
    { name: "语文作文提纲", any: ["语文", "提纲"], kinds: ["homework"], date: null }] } },
  B03: { title: "集合时间与适用对象", gold: { units: [
    { name: "合唱同学明天17:30音乐教室集合", any: ["集合", "合唱"], kinds: ["event"], date: "2026-12-01", time: "17:30", place: "音乐教室", audience: "合唱" }] } },
  B04: { title: "否定与条件豁免", gold: { units: [
    { name: "未交者周五前交实验报告", any: ["实验报告", "交齐", "交"], kinds: ["deadline", "homework"], date: "2026-12-04", deadline: true }], exemption: true } },
  B05: { title: "原事项取消与替代", events: [{ id: "e-dsc", title: "大扫除", subject: null, start: "2026-12-01T16:30" }],
    gold: { units: [{ name: "明天下午第四节班会", any: ["班会"], kinds: ["event"], date: "2026-12-01" }], changes: [["cancel", "e-dsc"]] } },
  B06: { title: "闲聊与不确定信息", gold: { units: [], irrelevant: true } },
  B07: { title: "一项任务的多个要求", gold: { units: [
    { name: "周五交研究性学习报告（含要求）", any: ["研究性学习报告", "报告"], kinds: ["deadline", "homework"], date: "2026-12-04" }] } },
  B08: { title: "时间表达与多项安排", gold: { units: [
    { name: "明天7:20到校", any: ["到校"], kinds: ["notice"], date: "2026-12-01", time: "07:20" },
    { name: "明天12:00前交英语作文", any: ["英语作文", "作文"], kinds: ["deadline", "homework"], date: "2026-12-01", time: "12:00", deadline: true },
    { name: "明天16:30操场集合", any: ["集合", "操场"], kinds: ["event"], date: "2026-12-01", time: "16:30", place: "操场" }] } },
};
export const MESSAGES = [
  ...V("B01", [
    "明天带数学练习册、英语报纸，物理实验报告周五提交。",
    "明天带数学练习册 英语报纸 物理实验报告周五交",
    "明天带数学练习册\n英语报纸\n物理实验报告周五交",
    "明天带数学练习册英语报纸物理实验报告周五交",
    "明天带数学练习册+英语报纸！！物理实验报告周五交哈",
  ]),
  ...V("B02", [
    "数学完成练习册第23页，英语背诵第三单元单词，语文完成作文提纲。",
    "数学小本23页 英语背unit3单词 语文写作文提纲",
    "数学：23页练习册\n英语：unit 3单词\n语文：作文提纲",
    "数学练习册23页英语背第三单元单词语文作文提纲",
    "数学p23（练习册）/英语背U3单词/语文作文提纲",
  ]),
  ...V("B03", [
    "参加合唱的同学明天下午五点半到音乐教室集合。",
    "合唱的明天下午5点半音乐教室集合哈",
    "明天17:30\n音乐教室\n合唱队的同学集合",
    "参加合唱的明天下午五点半音乐教室集合",
    "@合唱队 明天下午5：30 音乐教室集合！！",
  ]),
  ...V("B04", [
    "已经提交实验报告的同学无需重复提交，其余同学周五前交齐。",
    "交过实验报告的就不用再交了 没交的周五前交",
    "实验报告\n交过的不用管\n没交的周五前交齐",
    "实验报告已经交过的不用重复交没交的周五之前交齐",
    "实验报告交过的不用再交哈！！剩下的周五前交",
  ]),
  ...V("B05", [
    "明天的大扫除取消，改为下午第四节召开班会。",
    "明天不大扫除了 改成下午第四节开班会",
    "明天大扫除取消\n下午第4节开班会",
    "明天大扫除取消改下午第四节开班会",
    "大扫除取消❗明天下午第4节班会",
  ]),
  ...V("B06", [
    "听说下周可能要进行数学考试，是真的吗？",
    "听说下周可能要考数学真的假的",
    "下周可能考数学？？\n真的假的",
    "听说下周可能要考数学是真的吗",
    "听说下周可能考数学诶...真的假的啊😂",
  ]),
  ...V("B07", [
    "周五提交研究性学习报告，每组一份，封面注明所有组员姓名，并附上资料来源。",
    "研究性学习报告周五交 每组一份 封面写组员名字 资料来源也要附上",
    "研究性学习报告\n周五交\n每组一份\n封面写组员名字\n附资料来源",
    "周五交研究性学习报告每组一份封面写全组名字附资料来源",
    "周五交研究性学习报告（一组一份！！）封面组员姓名+资料来源",
  ]),
  ...V("B08", [
    "明天上午七点二十分到校，十二点前提交英语作文，下午四点半在操场集合。",
    "明早7点20到校 中午12点前交英语作文 下午4点半操场集合",
    "明天\n7:20 到校\n12:00前 英语作文\n16:30 操场集合",
    "明天早上七点二十到校中午十二点前交英语作文下午四点半操场集合",
    "明天7：20到校 / 12点前英语作文上交 / 16:30操场集合！",
  ]),
];
