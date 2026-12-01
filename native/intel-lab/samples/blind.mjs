/**
 * Blind set (Native 004, written 2026-11-29 after Core v2 was frozen). These messages were written
 * and labelled by hand before any of them was run through any group, and no rule was changed after
 * the first run. They exist because the original test split was looked at while Core v2 was being
 * tuned, so its scores are optimistic. Same gold format and same `now` as handwritten.mjs:
 * Friday 2026-11-27 20:00, so 周六=11-28, 周日=11-29, 周一/下周一=11-30, 周二=12-01, 周三=12-02,
 * 周四=12-03, 周五=12-04.
 */
const E = (id, title, subject, start, extra = {}) => ({ id, title, subject, start, ...extra });

export const BLIND = [
  // ---- irrelevant chatter
  { id: "b001", text: "老师我到家了", gold: { irrelevant: true } },
  { id: "b002", text: "这周食堂的红烧肉是真的好吃", gold: { irrelevant: true } },
  { id: "b003", text: "有没有人周末去图书馆，一起啊", gold: { irrelevant: true } },
  { id: "b004", text: "👍", gold: { irrelevant: true } },
  { id: "b005", text: "明天要交什么来着？", gold: { irrelevant: true } },
  { id: "b006", text: "我的校卡好像丢了，谁捡到告诉我一声", gold: { irrelevant: true } },
  { id: "b007", text: "好的，收到，谢谢", gold: { irrelevant: true } },
  { id: "b008", text: "外面下雪了！！", gold: { irrelevant: true } },
  { id: "b009", text: "这题答案是不是C啊", gold: { irrelevant: true } },
  { id: "b010", text: "生日快乐🎂", gold: { irrelevant: true } },
  // ---- single items
  { id: "b011", text: "周二交英语作文，题目是My Hometown", gold: { items: [["homework", "英语作文", "英语", "2026-12-01<", null, null, null]] } },
  { id: "b012", text: "下周三上午第二节数学小测，范围是第三章", gold: { items: [["exam", "小测", "数学", "2026-12-02", null, null, null]] } },
  { id: "b013", text: "周日下午三点在报告厅开学生会例会", gold: { items: [["event", "例会", undefined, "2026-11-29 15:00", "报告厅", null, null]] } },
  { id: "b014", text: "明天上午八点半体育馆集合拍毕业照", gold: { items: [["event", "毕业照", undefined, "2026-11-28 08:30", "体育馆", null, null]] } },
  { id: "b015", text: "周四之前把研学报名表交给生活委员", gold: { items: [["deadline", "报名表", null, "2026-12-03<", null, "生活委员", null]] } },
  { id: "b016", text: "化学作业：课本第56页1到5题", gold: { items: [["homework", "化学作业", "化学", null, null, null, null]] } },
  { id: "b017", text: "周一记得带校服外套，要升旗", gold: { items: [["bring", "校服", null, "2026-11-30", null, null, null]] } },
  { id: "b018", text: "下周二下午第七节在多功能厅听心理讲座", gold: { items: [["event", "心理讲座", undefined, "2026-12-01", "多功能厅", null, null]] } },
  { id: "b019", text: "生物期中考试定在12月10日上午", gold: { items: [["exam", "期中", "生物", "2026-12-10", null, null, null]] } },
  { id: "b020", text: "历史复习提纲背到第二单元，周一抽查", gold: { items: [["homework", "提纲", "历史", "2026-11-30", null, null, null]] } },
  { id: "b021", text: "篮球队的同学明天下午四点操场训练", gold: { items: [["event", "训练", undefined, "2026-11-28 16:00", "操场", null, "篮球队"]] } },
  { id: "b022", text: "住校生周日晚上七点前返校", gold: { items: [["notice", "返校", null, "2026-11-29 19:00", null, null, "住校生"]] } },
  { id: "b023", text: "语文周记本周五前交到讲台上", gold: { items: [["homework", "周记", "语文", "2026-12-04<", "讲台", null, null]] } },
  { id: "b024", text: "下周一开始午休时间改为12:30到13:30", gold: { items: [["notice", "午休", null, "2026-11-30", null, null, null]] } },
  { id: "b025", text: "英语听力测试周三下午在语音室进行，请带耳机", gold: { items: [["exam", "听力", "英语", "2026-12-02", "语音室", null, null], ["bring", "耳机", null, "2026-12-02", null, null, null]] } },
  // ---- several things in one message
  { id: "b026", text: "今晚作业：数学卷子一张，物理导学案第12页，英语背单词Unit5。", gold: { items: [["homework", "卷子", "数学", null, null, null, null], ["homework", "导学案", "物理", null, null, null, null], ["homework", "单词", "英语", null, null, null, null]] } },
  { id: "b027", text: "1. 周一交暑假社会实践表 2. 周二下午大扫除 3. 周三体检，早上不要吃早饭", gold: { items: [["deadline", "社会实践表", null, "2026-11-30<", null, null, null], ["event", "大扫除", undefined, "2026-12-01", null, null, null], ["event", "体检", undefined, "2026-12-02", null, null, null]] } },
  { id: "b028", text: "明天带上计算器，下午第一节物理考试，考完交实验册", gold: { items: [["bring", "计算器", null, "2026-11-28", null, null, null], ["exam", "考试", "物理", "2026-11-28", null, null, null], ["homework", "实验册", "物理", "2026-11-28<", null, null, null]] } },
  { id: "b029", text: "周四班会主题是安全教育，每组准备一个五分钟的小品，周三交剧本给班长", gold: { items: [["event", "班会", undefined, "2026-12-03", null, null, null], ["deadline", "剧本", null, "2026-12-02<", null, "班长", null]] } },
  { id: "b030", text: "合唱团周六上午九点排练，舞蹈队周六下午两点排练，地点都在艺术楼", gold: { items: [["event", "排练", undefined, "2026-11-28 09:00", "艺术楼", null, "合唱团"], ["event", "排练", undefined, "2026-11-28 14:00", "艺术楼", null, "舞蹈队"]] } },
  // ---- changes to things already on the list
  { id: "b031", text: "数学小测推迟到下周四", events: [E("e1", "数学小测", "数学", "2026-12-02T08:50")], gold: { items: [], changes: [["reschedule", "e1", "2026-12-03"]] } },
  { id: "b032", text: "明天的研学活动因为天气原因取消", events: [E("e2", "研学活动", null, "2026-11-28T08:00")], gold: { items: [], changes: [["cancel", "e2", null]] } },
  { id: "b033", text: "作文不用写800字了，600字就可以", events: [E("e3", "英语作文", "英语", "2026-12-01T23:59", { lastMentionAt: Date.parse("2026-11-27T18:30") })], gold: { items: [], changes: [["amend", "e3", null]] } },
  { id: "b034", text: "刚刚那条通知发错群了，大家忽略", events: [E("e4", "交研学报名表", null, "2026-12-03T23:59", { lastMentionAt: Date.parse("2026-11-27T19:57") })], gold: { items: [], changes: [["retract", "e4", null]] } },
  { id: "b035", text: "体检提前到周二", events: [E("e5", "体检", null, "2026-12-02T07:30")], gold: { items: [], changes: [["reschedule", "e5", "2026-12-01"]] } },
  { id: "b036", text: "参加竞赛的同学可以不交这次的周记", events: [E("e6", "交语文周记", "语文", "2026-12-04T23:59", { lastMentionAt: Date.parse("2026-11-27T17:00") })], gold: { items: [], changes: [["exempt", "e6", null]] } },
  { id: "b037", text: "心理讲座改到周三同一时间", events: [E("e7", "心理讲座", null, "2026-12-01T15:20")], gold: { items: [], changes: [["reschedule", "e7", "2026-12-02"]] } },
  { id: "b038", text: "周六的排练暂停", events: [E("e8", "合唱排练", null, "2026-11-28T09:00")], gold: { items: [], changes: [["cancel", "e8", null]] } },
  // ---- negation, uncertainty, things that are not tasks
  { id: "b039", text: "这周末没有作业，好好休息", gold: { irrelevant: true } },
  { id: "b040", text: "明天不用带课本", gold: { irrelevant: true } },
  { id: "b041", text: "期末考试时间还没定，定了再通知", gold: { irrelevant: true } },
  { id: "b042", text: "听说下周可能要月考？", gold: { irrelevant: true } },
  // ---- mixed: a new thing plus a change
  { id: "b043", text: "物理作业改成周二交，另外周一带量角器", events: [E("e9", "物理作业", "物理", "2026-11-30T23:59")], gold: { items: [["bring", "量角器", null, "2026-11-30", null, null, null]], changes: [["reschedule", "e9", "2026-12-01"]] } },
  { id: "b044", text: "大扫除取消，改成周二下午开年级大会", events: [E("e10", "大扫除", null, "2026-12-01T15:20")], gold: { items: [["event", "年级大会", undefined, "2026-12-01", null, null, null]], changes: [["cancel", "e10", null]] } },
  // ---- teacher style, long
  { id: "b045", text: "各位同学：本周日（11月29日）晚自习前，请将填好的家长意见回执交给各组组长，组长统一交给学习委员。未交的同学周一补交。", gold: { items: [["deadline", "回执", null, "2026-11-29<", null, "组长", null]] } },
  { id: "b046", text: "【通知】12月5日（周六）上午9:00在学校礼堂举行元旦文艺汇演彩排，参演同学提前15分钟到场。", gold: { items: [["event", "彩排", undefined, "2026-12-05 09:00", "礼堂", null, "参演"]] } },
  { id: "b047", text: "请各位同学于下周五前在校园网完成选课，逾期视为放弃", gold: { items: [["deadline", "选课", null, "2026-12-04<", null, null, null]] } },
  { id: "b048", text: "下周一早上7:20到校，第一节课前进行英语口语考试，按学号顺序进行", gold: { items: [["exam", "口语", "英语", "2026-11-30", null, null, null]] } },
];
