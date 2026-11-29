/**
 * Blind set 2 (Native 004 round 2). Written and labelled on 2026-11-29 BEFORE any rule work of this
 * round, then sealed: its sha256 is recorded in results/blind2.seal.json at the moment of writing, and it
 * is run exactly once, after the rules are frozen. Nothing in it may be used for tuning. It weights the
 * five weak spots found by blind set 1 (multi-item lists, negation, notices without a task verb, a new
 * thing plus a cancellation, follow-ups to an earlier message) but also keeps ordinary notices and chat.
 * Same gold format and same `now` as handwritten.mjs: Friday 2026-11-27 20:00, so 周六=11-28,
 * 周日=11-29, 周一/下周一=11-30, 周二=12-01, 周三=12-02, 周四=12-03, 周五=12-04.
 */
const E = (id, title, subject, start, extra = {}) => ({ id, title, subject, start, ...extra });
const recent = (min) => ({ lastMentionAt: Date.parse("2026-11-27T20:00") - min * 60000 });

export const BLIND2 = [
  // ---- chatter and questions (must stay empty)
  { id: "c001", text: "刚下课，累死了", gold: { irrelevant: true } },
  { id: "c002", text: "谁知道物理作业是哪几题？", gold: { irrelevant: true } },
  { id: "c003", text: "收到收到", gold: { irrelevant: true } },
  { id: "c004", text: "今天的数学课好难啊😭", gold: { irrelevant: true } },
  { id: "c005", text: "有没有人想周末一起打羽毛球", gold: { irrelevant: true } },
  { id: "c006", text: "老师辛苦了，祝您周末愉快", gold: { irrelevant: true } },
  { id: "c007", text: "我的作业本是不是落在教室了", gold: { irrelevant: true } },
  { id: "c008", text: "笑死，班长又迟到了", gold: { irrelevant: true } },
  // ---- negation and uncertainty (must stay empty)
  { id: "c009", text: "本周六不补课，大家在家好好休息", gold: { irrelevant: true } },
  { id: "c010", text: "这次周测不用带计算器", gold: { irrelevant: true } },
  { id: "c011", text: "期中考试具体安排还没出来，出来了第一时间通知大家", gold: { irrelevant: true } },
  { id: "c012", text: "明天没有早读", gold: { irrelevant: true } },
  { id: "c013", text: "好像下周要体检，但还不确定", gold: { irrelevant: true } },
  { id: "c014", text: "寒假作业暂时不布置", gold: { irrelevant: true } },
  // ---- notices without an explicit task verb
  { id: "c015", text: "走读生周一早上7:10前到校", gold: { items: [["notice", "到校", null, "2026-11-30 07:10", null, null, "走读生"]] } },
  { id: "c016", text: "下周起晚自习延长到21:40", gold: { items: [["notice", "晚自习", null, "2026-11-30", null, null, null]] } },
  { id: "c017", text: "周四下午第三节全校大扫除", gold: { items: [["event", "大扫除", undefined, "2026-12-03", null, null, null]] } },
  { id: "c018", text: "周日晚7点年级大会，地点报告厅", gold: { items: [["event", "年级大会", undefined, "2026-11-29 19:00", "报告厅", null, null]] } },
  { id: "c019", text: "12月8日起实行冬季作息时间", gold: { items: [["notice", "冬季作息", null, "2026-12-08", null, null, null]] } },
  { id: "c020", text: "住宿生周日18:30前返校签到", gold: { items: [["notice", "返校", null, "2026-11-29 18:30", null, null, "住宿生"]] } },
  { id: "c021", text: "下周二上午数学月考", gold: { items: [["exam", "月考", "数学", "2026-12-01", null, null, null]] } },
  { id: "c022", text: "周三中午12:20篮球队在体育馆集训", gold: { items: [["event", "集训", undefined, "2026-12-02 12:20", "体育馆", null, "篮球队"]] } },
  // ---- multi-item lists, with and without separators
  { id: "c023", text: "今天作业：语文默写古诗两首，数学练习册P45-46，化学预习第四节", gold: { items: [["homework", "默写", "语文", null, null, null, null], ["homework", "练习册", "数学", null, null, null, null], ["homework", "预习", "化学", null, null, null, null]] } },
  { id: "c024", text: "明天带：校服、饭卡、2B铅笔", gold: { items: [["bring", "校服", null, "2026-11-28", null, null, null], ["bring", "饭卡", null, "2026-11-28", null, null, null], ["bring", "2B铅笔", null, "2026-11-28", null, null, null]] } },
  { id: "c025", text: "周一交生物实验报告，周二英语听写Unit6，周三物理小测", gold: { items: [["homework", "生物实验报告", "生物", "2026-11-30<", null, null, null], ["exam", "听写", "英语", "2026-12-01", null, null, null], ["exam", "小测", "物理", "2026-12-02", null, null, null]] } },
  { id: "c026", text: "1.周四前上交体检表 2.周五下午开家长会 3.周六上午补课", gold: { items: [["deadline", "体检表", null, "2026-12-03<", null, null, null], ["event", "家长会", undefined, "2026-12-04", null, null, null], ["event", "补课", undefined, "2026-11-28", null, null, null]] } },
  { id: "c027", text: "英语背诵课文第三段并默写单词，下周一检查", gold: { items: [["homework", "背诵", "英语", "2026-11-30", null, null, null], ["homework", "默写单词", "英语", "2026-11-30", null, null, null]] } },
  { id: "c028", text: "物理卷子做完订正好，周日晚自习交给课代表；另外下周一带上量角器", gold: { items: [["homework", "物理卷子", "物理", "2026-11-29<", null, "课代表", null], ["bring", "量角器", null, "2026-11-30", null, null, null]] } },
  { id: "c029", text: "周末任务：历史复习第一单元、地理画一张中国地形简图", gold: { items: [["homework", "历史复习", "历史", null, null, null, null], ["homework", "地形简图", "地理", null, null, null, null]] } },
  { id: "c030", text: "合唱队周二下午排练，舞蹈队周三下午排练", gold: { items: [["event", "排练", undefined, "2026-12-01", null, null, "合唱队"], ["event", "排练", undefined, "2026-12-02", null, null, "舞蹈队"]] } },
  // ---- a new thing plus a change in one message
  { id: "c031", text: "周五的物理实验课取消，改为周四下午测验", events: [E("e1", "物理实验课", "物理", "2026-12-04T14:30")], gold: { items: [["exam", "测验", "物理", "2026-12-03", null, null, null]], changes: [["cancel", "e1", null]] } },
  { id: "c032", text: "数学作业改到周三交，周二另外交一份错题整理", events: [E("e2", "数学作业", "数学", "2026-12-01T23:59")], gold: { items: [["homework", "错题整理", "数学", "2026-12-01<", null, null, null]], changes: [["reschedule", "e2", "2026-12-02"]] } },
  { id: "c033", text: "班会推迟到下周五，这周四改开安全教育讲座", events: [E("e3", "班会", null, "2026-12-03T16:00")], gold: { items: [["event", "安全教育讲座", undefined, "2026-12-03", null, null, null]], changes: [["reschedule", "e3", "2026-12-04"]] } },
  { id: "c034", text: "周六补课取消，作为补偿大家周日完成一套数学卷", events: [E("e4", "补课", null, "2026-11-28T08:00")], gold: { items: [["homework", "数学卷", "数学", "2026-11-29", null, null, null]], changes: [["cancel", "e4", null]] } },
  { id: "c035", text: "英语听写不考了，改成背诵检查，时间不变", events: [E("e5", "英语听写", "英语", "2026-12-01T07:40")], gold: { items: [["exam", "背诵检查", "英语", "2026-12-01", null, null, null]], changes: [["cancel", "e5", null]] } },
  // ---- pure changes
  { id: "c036", text: "化学小测推迟一周", events: [E("e6", "化学小测", "化学", "2026-12-02T10:30")], gold: { items: [], changes: [["reschedule", "e6", "2026-12-09"]] } },
  { id: "c037", text: "明天的升旗仪式因雨取消", events: [E("e7", "升旗仪式", null, "2026-11-28T07:30")], gold: { items: [], changes: [["cancel", "e7", null]] } },
  { id: "c038", text: "家长会时间改为下午三点", events: [E("e8", "家长会", null, "2026-12-04T14:00")], gold: { items: [], changes: [["reschedule", "e8", "2026-12-04"]] } },
  { id: "c039", text: "上一条通知作废", events: [E("e9", "交体检表", null, "2026-12-03T23:59", recent(3))], gold: { items: [], changes: [["retract", "e9", null]] } },
  { id: "c040", text: "已经报名的同学这次不用再填表", events: [E("e10", "填报名表", null, "2026-12-02T23:59", recent(30))], gold: { items: [], changes: [["exempt", "e10", null]] } },
  // ---- follow-ups to an earlier message (amend, not a new item)
  { id: "c041", text: "补充一下：报告要用A4纸手写", events: [E("e11", "交生物实验报告", "生物", "2026-11-30T23:59", recent(10))], gold: { items: [], changes: [["amend", "e11", null]] } },
  { id: "c042", text: "刚才说的大会地点改到操场", events: [E("e12", "年级大会", null, "2026-11-29T19:00", recent(15))], gold: { items: [], changes: [["amend", "e12", null]] } },
  { id: "c043", text: "另外，交的时候按学号排好", events: [E("e13", "交物理卷子", "物理", "2026-11-29T19:00", recent(5))], gold: { items: [], changes: [["amend", "e13", null]] } },
  { id: "c044", text: "记得写上班级和姓名", events: [E("e14", "交历史小论文", "历史", "2026-12-01T23:59", recent(8))], gold: { items: [], changes: [["amend", "e14", null]] } },
  { id: "c045", text: "测验范围是第三、四章", events: [E("e15", "物理测验", "物理", "2026-12-03T14:30", recent(20))], gold: { items: [], changes: [["amend", "e15", null]] } },
  // ---- ordinary single notices
  { id: "c046", text: "周二之前把研学费用交给生活委员", gold: { items: [["deadline", "研学费用", null, "2026-12-01<", null, "生活委员", null]] } },
  { id: "c047", text: "下周三下午第一节在实验楼做化学实验", gold: { items: [["event", "化学实验", undefined, "2026-12-02", "实验楼", null, null]] } },
  { id: "c048", text: "周末完成政治练习册第五课", gold: { items: [["homework", "练习册", "政治", null, null, null, null]] } },
  { id: "c049", text: "周一升旗请穿正装校服", gold: { items: [["bring", "校服", null, "2026-11-30", null, null, null]] } },
  { id: "c050", text: "12月6日上午9点在图书馆举行读书分享会，欢迎参加", gold: { items: [["event", "读书分享会", undefined, "2026-12-06 09:00", "图书馆", null, null]] } },
  { id: "c051", text: "请参加竞赛的同学周四中午到办公室领准考证", gold: { items: [["event", "准考证", undefined, "2026-12-03", "办公室", null, "竞赛"]] } },
  { id: "c052", text: "地理作业：完成课本第62页思考题，下周一上课前交", gold: { items: [["homework", "思考题", "地理", "2026-11-30<", null, null, null]] } },
  { id: "c053", text: "周五晚自习第二节进行英语周测", gold: { items: [["exam", "周测", "英语", "2026-12-04", null, null, null]] } },
  { id: "c054", text: "社团报名表本周日中午前交到团委办公室", gold: { items: [["deadline", "报名表", null, "2026-11-29<", "团委办公室", null, null]] } },
  { id: "c055", text: "明天下午两点高二全体在礼堂看电影《长津湖》", gold: { items: [["event", "看电影", undefined, "2026-11-28 14:00", "礼堂", null, "高二"]] } },
  // ---- long teacher notices
  { id: "c056", text: "各位家长、同学：根据学校安排，下周一（11月30日）上午进行视力检查，请同学们佩戴眼镜的带好眼镜。", gold: { items: [["event", "视力检查", undefined, "2026-11-30", null, null, null], ["bring", "眼镜", null, "2026-11-30", null, null, "佩戴眼镜"]] } },
  { id: "c057", text: "【温馨提示】近期降温，请同学们注意添衣保暖。周二下午体育课改在室内体育馆上。", events: [E("e16", "体育课", "体育", "2026-12-01T15:20")], gold: { items: [], changes: [["amend", "e16", null]] } },
  { id: "c058", text: "通知：本周五（12月4日）下午放学后，各班班长到三楼会议室开会，请准时参加。", gold: { items: [["event", "开会", undefined, "2026-12-04", "三楼会议室", null, "班长"]] } },
  { id: "c059", text: "同学们，周日晚自习前请把这周的错题本交上来，没写完的周一补交。谢谢配合！", gold: { items: [["homework", "错题本", null, "2026-11-29<", null, null, null]] } },
  { id: "c060", text: "温馨提醒：明天考试的同学请提前20分钟进场，不得携带手机。", gold: { items: [["notice", "进场", null, "2026-11-28", null, null, "考试"]] } },
];
