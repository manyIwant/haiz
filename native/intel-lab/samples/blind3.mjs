/**
 * Blind set 3 (Native 004 round 3, the HAIZ model research). Written and labelled on 2026-11-29 BEFORE
 * the round-3 training data, any model training and any rule change, then sealed: its sha256 is in
 * results/blind3.seal.json from the moment of writing. It is run exactly once per frozen system, at the
 * end of the round. Nothing in it may be used for training, tuning, thresholds or feature choice.
 *
 * Honesty note: the same author (Claude) writes this set and the training data. To limit leakage the
 * training data is written afterwards from other scenarios and templates, and never by copying from here.
 *
 * Same gold format and `now` as handwritten.mjs: Friday 2026-11-27 20:00, so 今晚=11-27, 明天/周六=11-28,
 * 后天/周日=11-29, 周一=11-30, 周二=12-01, 周三=12-02, 周四=12-03, 周五=12-04.
 * Item gold: [kind, key, subject, when, place, recipient, audience]; undefined = not scored, null = must be empty.
 */
const E = (id, title, subject, start, extra = {}) => ({ id, title, subject, start, ...extra });
const recent = (min) => ({ lastMentionAt: Date.parse("2026-11-27T20:00") - min * 60000 });

export const BLIND3 = [
  // ---- chatter, questions, reactions
  { id: "d001", text: "今天数学课好困啊", gold: { irrelevant: true } },
  { id: "d002", text: "谁的水杯落在实验室了", gold: { irrelevant: true } },
  { id: "d003", text: "老师辛苦啦，周末愉快", gold: { irrelevant: true } },
  { id: "d004", text: "物理第三题有人会吗", gold: { irrelevant: true } },
  { id: "d005", text: "[图片]", gold: { irrelevant: true } },
  { id: "d006", text: "收到收到", gold: { irrelevant: true } },
  { id: "d007", text: "明天几点到校来着", gold: { irrelevant: true } },
  { id: "d008", text: "今晚的月亮好圆", gold: { irrelevant: true } },
  { id: "d009", text: "求一份化学笔记，私我", gold: { irrelevant: true } },
  { id: "d010", text: "恭喜我们班拿了拔河第一！", gold: { irrelevant: true } },
  { id: "d011", text: "嗯嗯好的", gold: { irrelevant: true } },
  { id: "d012", text: "上周的作业本发下来了吗", gold: { irrelevant: true } },
  // ---- negation and uncertainty: nothing to do
  { id: "d013", text: "明天的早读不用来了", gold: { irrelevant: true } },
  { id: "d014", text: "这次月考不排名次，大家放平心态", gold: { irrelevant: true } },
  { id: "d015", text: "周末作业暂时没有，等通知", gold: { irrelevant: true } },
  { id: "d016", text: "运动会的具体日期学校还在商量", gold: { irrelevant: true } },
  { id: "d017", text: "体育课不用换衣服", gold: { irrelevant: true } },
  { id: "d018", text: "据说下周要换座位，还没确定", gold: { irrelevant: true } },
  { id: "d019", text: "今天没有晚自习作业", gold: { irrelevant: true } },
  { id: "d020", text: "英语周测可能会推迟，具体等老师说", gold: { irrelevant: true } },
  // ---- notices without a task verb
  { id: "d021", text: "走读生周一早上七点十分前到班", gold: { items: [["notice", "到班", null, "2026-11-30 07:10<", null, null, "走读生"]] } },
  { id: "d022", text: "下周起晚自习延长到九点半", gold: { items: [["notice", "晚自习", null, "2026-11-30", null, null, null]] } },
  { id: "d023", text: "周三下午第三节起停课，全校消防演练", gold: { items: [["event", "消防演练", undefined, "2026-12-02", null, null, null]] } },
  { id: "d024", text: "元旦放假三天，1月1日至3日", gold: { items: [["notice", "放假", null, "2027-01-01", null, null, null]] } },
  { id: "d025", text: "周日下午五点住校生返校，宿舍六点开门", gold: { items: [["notice", "返校", null, "2026-11-29 17:00", null, null, "住校生"]] } },
  { id: "d026", text: "明天上午八点高一新生体检，在校医室", gold: { items: [["event", "体检", undefined, "2026-11-28 08:00", "校医室", null, "高一新生"]] } },
  { id: "d027", text: "下周一的升旗仪式由我们班主持", gold: { items: [["event", "升旗仪式", undefined, "2026-11-30", null, null, null]] } },
  { id: "d028", text: "周四全天模拟考，按考场座位表入座", gold: { items: [["exam", "模拟考", undefined, "2026-12-03", null, null, null]] } },
  // ---- single ordinary items
  { id: "d029", text: "周一前把数学错题本交给学习委员", gold: { items: [["homework", "错题本", "数学", "2026-11-30<", null, "学习委员", null]] } },
  { id: "d030", text: "语文：《背影》全文朗读录音，周日晚上发到群里", gold: { items: [["homework", "朗读", "语文", "2026-11-29", null, null, null]] } },
  { id: "d031", text: "周二早读听写英语单词Unit6", gold: { items: [["exam", "听写", "英语", "2026-12-01", null, null, null]] } },
  { id: "d032", text: "明天下午两点半在小礼堂开家长会", gold: { items: [["event", "家长会", undefined, "2026-11-28 14:30", "小礼堂", null, null]] } },
  { id: "d033", text: "化学实验报告下周三之前交到化学办公室", gold: { items: [["homework", "实验报告", "化学", "2026-12-02<", "化学办公室", null, null]] } },
  { id: "d034", text: "周五第二节课地理小测，范围是气候那一章", gold: { items: [["exam", "小测", "地理", "2026-12-04", null, null, null]] } },
  { id: "d035", text: "请各位同学周四前在问卷星完成心理健康问卷", gold: { items: [["deadline", "问卷", null, "2026-12-03<", null, null, null]] } },
  { id: "d036", text: "下周一记得带上户口本复印件", gold: { items: [["bring", "户口本复印件", null, "2026-11-30", null, null, null]] } },
  { id: "d037", text: "生物练习册第四章周一检查", gold: { items: [["homework", "练习册", "生物", "2026-11-30", null, null, null]] } },
  { id: "d038", text: "今晚九点前在小程序上接龙报体温", gold: { items: [["deadline", "接龙", null, "2026-11-27 21:00<", null, null, null]] } },
  { id: "d039", text: "辩论队周日上午十点在302教室集训", gold: { items: [["event", "集训", undefined, "2026-11-29 10:00", "302教室", null, "辩论队"]] } },
  { id: "d040", text: "政治周测下周二上午第一节", gold: { items: [["exam", "周测", "政治", "2026-12-01", null, null, null]] } },
  { id: "d041", text: "周三之前交班费50元给生活委员", gold: { items: [["deadline", "班费", null, "2026-12-02<", null, "生活委员", null]] } },
  { id: "d042", text: "历史手抄报周五交，主题是丝绸之路", gold: { items: [["homework", "手抄报", "历史", "2026-12-04<", null, null, null]] } },
  { id: "d043", text: "明天下午四点学生会全体成员到团委办公室开会", gold: { items: [["event", "开会", undefined, "2026-11-28 16:00", "团委办公室", null, "学生会"]] } },
  { id: "d044", text: "周日晚上七点在线上观看安全教育直播", gold: { items: [["event", "直播", undefined, "2026-11-29 19:00", null, null, null]] } },
  // ---- several things in one message
  { id: "d045", text: "周末作业：语文周记一篇，数学卷子两张，英语完形填空两篇", gold: { items: [["homework", "周记", "语文", null, null, null, null], ["homework", "卷子", "数学", null, null, null, null], ["homework", "完形填空", "英语", null, null, null, null]] } },
  { id: "d046", text: "明天带饭卡和校徽，上午九点操场集合去社会实践", gold: { items: [["bring", "饭卡", null, "2026-11-28", null, null, null], ["event", "集合", undefined, "2026-11-28 09:00", "操场", null, null]] } },
  { id: "d047", text: "一、周一交选科意向表；二、周二下午家长开放日；三、周三起执行冬季作息", gold: { items: [["deadline", "选科意向表", null, "2026-11-30<", null, null, null], ["event", "家长开放日", undefined, "2026-12-01", null, null, null], ["notice", "冬季作息", null, "2026-12-02", null, null, null]] } },
  { id: "d048", text: "物理：练习册P23-25；化学：预习第五节", gold: { items: [["homework", "练习册", "物理", null, null, null, null], ["homework", "预习", "化学", null, null, null, null]] } },
  { id: "d049", text: "周二数学测验，周四英语测验，都在第一节", gold: { items: [["exam", "测验", "数学", "2026-12-01", null, null, null], ["exam", "英语测验", "英语", "2026-12-03", null, null, null]] } },
  { id: "d050", text: "今晚背古诗两首，明早默写", gold: { items: [["homework", "古诗", undefined, "2026-11-27", null, null, null], ["exam", "默写", undefined, "2026-11-28", null, null, null]] } },
  { id: "d051", text: "男生周三下午测1000米，女生周四下午测800米", gold: { items: [["exam", "1000米", "体育", "2026-12-02", null, null, "男生"], ["exam", "800米", "体育", "2026-12-03", null, null, "女生"]] } },
  { id: "d052", text: "请大家周日前交研学费用，周一早上七点校门口上车，记得带身份证", gold: { items: [["deadline", "研学费用", null, "2026-11-29<", null, null, null], ["event", "上车", undefined, "2026-11-30 07:00", "校门口", null, null]] } },
  { id: "d053", text: "生物：背第三章知识点。地理：完成地图册第8页。", gold: { items: [["homework", "知识点", "生物", null, null, null, null], ["homework", "地图册", "地理", null, null, null, null]] } },
  { id: "d054", text: "课代表周一收作文，周二收周记", gold: { items: [["homework", "作文", undefined, "2026-11-30", null, null, null], ["homework", "周记", undefined, "2026-12-01", null, null, null]] } },
  // ---- changes to things already on the list
  { id: "d055", text: "周一的英语听写改到周三", events: [E("e1", "英语听写", "英语", "2026-11-30T07:30")], gold: { items: [], changes: [["reschedule", "e1", "2026-12-02"]] } },
  { id: "d056", text: "家长会因故取消", events: [E("e2", "家长会", null, "2026-11-28T14:30")], gold: { items: [], changes: [["cancel", "e2", null]] } },
  { id: "d057", text: "刚才发的作业有误，请以这条为准：数学只做卷子第一面", events: [E("e3", "数学卷子", "数学", "2026-11-30T07:30", recent(5))], gold: { items: [], changes: [["amend", "e3", null]] } },
  { id: "d058", text: "上面那条撤回，发错班级了", events: [E("e4", "交班费", null, "2026-12-02T23:59", recent(2))], gold: { items: [], changes: [["retract", "e4", null]] } },
  { id: "d059", text: "化学实验报告延期到下周五交", events: [E("e5", "化学实验报告", "化学", "2026-12-02T23:59")], gold: { items: [], changes: [["reschedule", "e5", "2026-12-04"]] } },
  { id: "d060", text: "已经交过问卷的同学不用重复提交", events: [E("e6", "心理健康问卷", null, "2026-12-03T23:59")], gold: { items: [], changes: [["exempt", "e6", null]] } },
  { id: "d061", text: "地理小测提前到周四", events: [E("e7", "地理小测", "地理", "2026-12-04T08:50")], gold: { items: [], changes: [["reschedule", "e7", "2026-12-03"]] } },
  { id: "d062", text: "明天的社会实践暂停，等天气好了再安排", events: [E("e8", "社会实践", null, "2026-11-28T09:00")], gold: { items: [], changes: [["cancel", "e8", null]] } },
  { id: "d063", text: "辩论队的集训地点换到图书馆二楼", events: [E("e9", "辩论队集训", null, "2026-11-29T10:00")], gold: { items: [], changes: [["amend", "e9", null]] } },
  { id: "d064", text: "校队同学这周可以不参加跑操", events: [E("e10", "跑操", null, "2026-11-30T06:40")], gold: { items: [], changes: [["exempt", "e10", null]] } },
  // ---- a new thing plus a change, in one message
  { id: "d065", text: "周二的物理测验取消了，改成周二交一份复习提纲", events: [E("e11", "物理测验", "物理", "2026-12-01T08:00")], gold: { items: [["homework", "复习提纲", "物理", "2026-12-01<", null, null, null]], changes: [["cancel", "e11", null]] } },
  { id: "d066", text: "政治周测推迟到周四，周二先交一份时政摘抄", events: [E("e12", "政治周测", "政治", "2026-12-01T08:00")], gold: { items: [["homework", "时政摘抄", "政治", "2026-12-01<", null, null, null]], changes: [["reschedule", "e12", "2026-12-03"]] } },
  { id: "d067", text: "家长开放日改到下周，周二下午改为正常上课", events: [E("e13", "家长开放日", null, "2026-12-01T14:00")], gold: { items: [], changes: [["reschedule", "e13", null]] } },
  { id: "d068", text: "语文周记这周不用写了，改成读一篇课外文章写读后感", events: [E("e14", "语文周记", "语文", "2026-12-04T23:59")], gold: { items: [["homework", "读后感", "语文", undefined, null, null, null]], changes: [["cancel", "e14", null]] } },
  // ---- follow-ups to an earlier message
  { id: "d069", text: "补充：错题本要用红笔订正", events: [E("e15", "数学错题本", "数学", "2026-11-30T23:59", recent(10))], gold: { items: [], changes: [["amend", "e15", null]] } },
  { id: "d070", text: "刚才说的手抄报，用A3纸", events: [E("e16", "历史手抄报", "历史", "2026-12-04T23:59", recent(8))], gold: { items: [], changes: [["amend", "e16", null]] } },
  { id: "d071", text: "实验报告记得附上原始数据", events: [E("e17", "化学实验报告", "化学", "2026-12-02T23:59", recent(30))], gold: { items: [], changes: [["amend", "e17", null]] } },
  { id: "d072", text: "另外，研学那天要穿校服", events: [E("e18", "研学", null, "2026-11-30T07:00", recent(4))], gold: { items: [], changes: [["amend", "e18", null]] } },
  { id: "d073", text: "朗读录音不要超过三分钟", events: [E("e19", "语文朗读录音", "语文", "2026-11-29T21:00", recent(20))], gold: { items: [], changes: [["amend", "e19", null]] } },
  { id: "d074", text: "家长会请家长带笔记本", events: [E("e20", "家长会", null, "2026-11-28T14:30", recent(15))], gold: { items: [], changes: [["amend", "e20", null]] } },
  // ---- teacher style, long
  { id: "d075", text: "【重要通知】各位同学：下周一（11月30日）上午第一、二节进行期中质量检测（语文），请带好2B铅笔和黑色签字笔，提前十分钟进考场。", gold: { items: [["exam", "质量检测", "语文", "2026-11-30", null, null, null]] } },
  { id: "d076", text: "同学们好，本周五（12月4日）前请将寒假社会实践计划书电子版发到班级邮箱，逾期不收。", gold: { items: [["deadline", "计划书", null, "2026-12-04<", null, null, null]] } },
  { id: "d077", text: "@所有人 周日晚自习前，请把这周的学案按小组收齐交到讲台，组长负责清点。", gold: { items: [["homework", "学案", null, "2026-11-29<", "讲台", null, null]] } },
  { id: "d078", text: "各位家长、同学：学校定于12月2日（周三）下午举行冬季长跑比赛，参赛同学两点在田径场检录。", gold: { items: [["event", "长跑比赛", undefined, "2026-12-02 14:00", "田径场", null, "参赛"]] } },
  { id: "d079", text: "温馨提示：近期流感高发，请大家勤洗手、多通风，有发热症状及时告知班主任。", gold: { irrelevant: true } },
  { id: "d080", text: "通知：本周六上午八点半，高二全体同学在报告厅参加学业规划讲座，请准时入场，不得迟到。", gold: { items: [["event", "讲座", undefined, "2026-11-28 08:30", "报告厅", null, null]] } },
];
