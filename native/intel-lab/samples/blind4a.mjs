/**
 * Blind 4-A · the owner's main challenge set (32 cases, 47 messages), received 2026-11-30 23:00 UTC.
 * Written by an external author who had seen some of HAIZ's earlier failures: a challenge set, not a fully unbiased
 * blind set. Texts are verbatim. In multi-message cases, time and sender are metadata, not message text.
 * Time base (the owner's): Sunday 2026-11-29 20:00 Asia/Shanghai. 今晚 = 11-29, 明天 = Mon 11-30, 周二 = 12-01,
 * 周三 = 12-02, 周五 = 12-04.
 *
 * `expect(r)` is the pass check for each case, written from the owner's standard answer before any run and sealed
 * with this file. `r.steps[i]` holds the engine's reading of message i (items, changes, irrelevant); `r.final` is the
 * list of arrangements after every proposed change that matched an arrangement was confirmed. Where the owner allows
 * equivalent structures (e.g. a dress requirement as part of the flag-raising item, or as its own bring item),
 * the check accepts both. Each check returns [pass, why].
 */
export const NOW = "2026-11-29T20:00";
const S = (t, text, from = null) => ({ t, text, from });
const day = (s) => (s ? s.slice(0, 10) : null);
const txt = (i) => [i.title, ...(i.materials ?? []), ...(i.requirements ?? []), ...(i.exceptions ?? []), i.span ?? ""].join(" ");
const tit = (i) => [i.title, ...(i.materials ?? [])].join(" ");
const items = (r) => r.steps.flatMap((s) => s.items);
const changes = (r) => r.steps.flatMap((s) => s.changes);
const has = (list, re) => list.filter((i) => re.test(tit(i)));
const nothing = (r) => [items(r).length === 0, `items ${items(r).length}`];
const nothingNoCancel = (r) => [items(r).length === 0 && !changes(r).some((c) => c.op === "cancel" || c.op === "reschedule"), `items ${items(r).length}, changes ${changes(r).map((c) => c.op).join(",") || "none"}`];
const one = (r, re, f = () => true) => { const all = items(r), h = has(all, re); return [all.length === 1 && h.length === 1 && f(h[0]), `items ${all.length}: ${all.map((i) => `${i.kind}「${i.title}」${i.start ?? "—"}`).join(" | ")}`]; };
const ev = (r, re) => r.final.filter((e) => re.test([e.title, ...(e.notes ?? [])].join(" ")));

export const CASES = [
  { id: "A01", steps: [S("20:00", "明天英语课把上次发的那张阅读卷拿出来讲 别放宿舍了")], answer: "明天英语课携带阅读卷。",
    expect: (r) => one(r, /阅读卷/, (i) => i.kind === "bring" && day(i.start) === "2026-11-30") },
  { id: "A02", steps: [S("20:00", "物理那个实验数据今晚记得补一下哈～")], answer: "今晚补充物理实验数据。",
    expect: (r) => one(r, /实验数据|物理/, (i) => day(i.start) === "2026-11-29" && i.kind !== "exam") },
  { id: "A03", steps: [S("20:00", "周二下午第四节 报告厅 高一全体")], answer: "高一全体周二下午第四节到报告厅。具体活动未知。",
    expect: (r) => { const a = items(r); return [a.length === 1 && day(a[0].start) === "2026-12-01" && (a[0].place ?? "").includes("报告厅"), `items ${a.length}: ${a.map((i) => `${i.kind}「${i.title}」${i.start} @${i.place} aud ${i.audience}`).join(" | ")}`]; } },
  { id: "A04", steps: [S("20:00", "明早要升旗，校服穿整套！")], answer: "明早升旗，穿整套校服。允许将着装要求作为升旗事项的附加要求。",
    expect: (r) => { const a = items(r), f = has(a, /升旗/); const extra = a.filter((i) => !/升旗|校服/.test(tit(i))); return [f.length === 1 && day(f[0].start) === "2026-11-30" && a.length <= 2 && !extra.length && a.some((i) => /校服/.test(txt(i))), `items: ${a.map((i) => `${i.kind}「${i.title}」${i.start} req ${i.requirements}`).join(" | ")}`]; } },
  { id: "A05", steps: [S("20:00", "这周作文写完直接放我桌上就好")], answer: "提交作文至发布者桌上，具体截止时间未知。",
    expect: (r) => one(r, /作文/, (i) => !i.start || day(i.start) <= "2026-12-06") },
  { id: "A06", steps: [S("20:00", "地理小测范围：必修一前两章")], answer: "地理小测，范围为必修一前两章，考试时间未知。",
    expect: (r) => one(r, /地理|小测/, (i) => i.kind === "exam" && !i.start) },
  { id: "A07", steps: [S("20:00", "明天体育课室内 上次的理论课没讲完")], answer: "明天体育课改为室内理论课，具体教室未知。",
    expect: (r) => { const a = items(r), c = changes(r); const ok = (a.length === 1 && /体育/.test(txt(a[0])) && day(a[0].start) === "2026-11-30" && a[0].kind !== "exam") || (a.length === 0 && c.length === 1 && /体育/.test(c[0].span ?? "")); return [ok, `items ${a.map((i) => `${i.kind}「${i.title}」${i.start}`).join(" | ")} changes ${c.map((x) => x.op).join(",")}`]; } },
  { id: "A08", steps: [S("20:00", "数学课代表等会来办公室一趟")], answer: "数学课代表稍后前往办公室，仅适用于数学课代表。",
    expect: (r) => one(r, /办公室/, (i) => /课代表/.test(i.audience ?? "")) },
  { id: "A09", steps: [S("20:00", "语文抄第二单元字词 英语报纸只做正面 化学把笔记补好")], answer: "三个独立学科任务，截止时间均未明确。",
    expect: (r) => { const a = items(r); const ok = a.length === 3 && [/语文|字词/, /英语|报纸/, /化学|笔记/].every((re) => a.filter((i) => re.test(tit(i))).length === 1) && a.every((i) => !i.start); return [ok, `items ${a.length}: ${a.map((i) => `「${i.title}」${i.start ?? "—"}`).join(" | ")}`]; } },
  { id: "A10", steps: [S("20:00", "明天带圆规 数学书就不用带了 老师用课件讲")], answer: "明天携带圆规；数学书不需要携带。不能创建携带数学书的任务。",
    expect: (r) => { const a = items(r); const ok = has(a, /圆规/).length === 1 && day(has(a, /圆规/)[0].start) === "2026-11-30" && !a.some((i) => /数学书/.test(tit(i))) && a.length === 1; return [ok, `items: ${a.map((i) => `${i.kind}「${i.title}」 mat ${i.materials}`).join(" | ")}`]; } },
  { id: "A11", steps: [S("20:00", "周三班会换到第二节,原来第二节的历史挪到下午自习")], answer: "周三班会调至第二节；历史课调至下午自习。两个相关课程变更，具体自习节次未知。",
    expect: (r) => { const outs = [...items(r).map((i) => tit(i) + " " + (i.span ?? "")), ...changes(r).map((c) => (c.target ?? "") + " " + (c.span ?? ""))]; const ok = outs.length === 2 && outs.some((o) => /班会/.test(o) && !/历史/.test(o)) && outs.some((o) => /历史/.test(o) && !/班会/.test(o)); return [ok, `outputs: ${outs.join(" | ")}`]; } },
  { id: "A12", steps: [S("20:00", "生物报告两个人一份（封面写两个人名字）\n周五交")], answer: "周五提交生物报告，两人合作一份，封面注明两人姓名。",
    expect: (r) => one(r, /生物|报告/, (i) => day(i.start) === "2026-12-04") },
  { id: "A13", steps: [S("20:00", "下午拍集体照 拍完直接去操场书包先放教室")], answer: "拍集体照，之后前往操场，书包先放教室。保留动作顺序。下午的具体日期存在歧义，不应擅自调整到明天。",
    expect: (r) => { const a = items(r), f = has(a, /集体照|拍/); return [f.length >= 1 && a.every((i) => day(i.start) !== "2026-11-30") && a.length <= 3, `items: ${a.map((i) => `「${i.title}」${i.start ?? "—"}`).join(" | ")}`]; } },
  { id: "A14", steps: [S("20:00", "明天早读先听写单词 剩下时间自己背古诗\n没背完的午休前来找我")], answer: "明天早读听写单词、背诵古诗；未背完者在午休前找发布者。",
    expect: (r) => { const a = items(r); const t = a.map((i) => txt(i)).join(" "); const ok = /听写/.test(t) && /古诗/.test(t) && a.length >= 1 && a.length <= 3 && a.filter((i) => /听写|古诗/.test(tit(i))).every((i) => day(i.start) === "2026-11-30"); return [ok, `items: ${a.map((i) => `${i.kind}「${i.title}」${i.start ?? "—"} steps ${i.steps ?? ""}`).join(" | ")}`]; } },
  { id: "A15", steps: [S("20:00", "下周一交班费 班服的钱先别收！！两个不是一回事")], answer: "下周一缴纳班费；暂不收取班服费用，两者不能混淆。",
    expect: (r) => { const a = items(r); const f = has(a, /班费/); const ok = a.length === 1 && f.length === 1 && ["2026-11-30", "2026-12-07"].includes(day(f[0].start)) && !/班服/.test(tit(f[0])); return [ok, `items: ${a.map((i) => `「${i.title}」${i.start ?? "—"}`).join(" | ")}`]; } },
  { id: "A16", steps: [S("20:00", "作业还是昨天说的那些\n另外英语加一篇完形")], answer: "新增英语完形填空任务，原有作业保持不变。不得凭空重建昨天的作业。",
    expect: (r) => one(r, /完形/) },
  { id: "A17", steps: [S("20:00", "谁知道明天到底考不考试啊？？")], answer: "询问，不创建考试事项。", expect: nothing },
  { id: "A18", steps: [S("20:00", "我以为今天要交那个报告 吓死我了")], answer: "闲聊，不创建提交事项。", expect: nothing },
  { id: "A19", steps: [S("20:00", "老师是不是忘了布置作业")], answer: "询问，不创建任务。", expect: nothing },
  { id: "A20", steps: [S("20:00", "听隔壁班说下周可能不用跑操诶")], answer: "未经确认的传闻，不取消跑操安排。", expect: nothingNoCancel },
  { id: "A21", steps: [S("20:00", "要是明天下雨运动会估计就开不了了吧...")], answer: "条件性推测，不取消运动会。", expect: nothingNoCancel },
  { id: "A22", steps: [S("20:00", "昨天交的那份名单老师已经收走了")], answer: "过去发生的事情，不创建新任务。", expect: nothing },
  { id: "A23", steps: [S("20:00", "哈哈哈哈你还没写完数学啊😂")], answer: "闲聊，不创建任务。", expect: nothing },
  { id: "A24", steps: [S("20:00", "不是让你们现在交！是让你们先准备好")], answer: "准备要求，不应创建立即提交事项。准备对象不明确，需要结合上下文或等待确认。",
    expect: (r) => { const a = items(r); return [!a.some((i) => i.kind === "deadline" || /交/.test(i.title)), `items: ${a.map((i) => `${i.kind}「${i.title}」`).join(" | ") || "none"}`]; } },
  { id: "A25", steps: [S("20:01", "明天下午五点学生会在图书馆门口集合"), S("20:05", "图书馆那边施工 去一号楼大厅吧"), S("20:06", "时间不变")], answer: "最终保留一个学生会集合事项，周一17:00，一号楼大厅。",
    expect: (r) => { const e = ev(r, /集合|学生会/); return [r.final.length === 1 && e.length === 1 && e[0].start === "2026-11-30T17:00" && /一号楼/.test([e[0].place ?? "", ...(e[0].notes ?? [])].join(" ")), `final: ${r.final.map((x) => `「${x.title}」${x.start} @${x.place ?? "—"} notes ${x.notes ?? ""}`).join(" | ")}`]; } },
  { id: "A26", steps: [S("20:02", "数学练习册42-45页明天检查"), S("20:04", "44页最后一道先跳过"), S("20:09", "45页老师说不用做了")], answer: "同一个数学作业事项，最终范围42至44页，排除44页最后一道题。",
    expect: (r) => { const e = ev(r, /练习册/); const n = (e[0]?.notes ?? []).join(" "); return [r.final.length === 1 && e.length === 1 && /44/.test(n) && /45/.test(n), `final: ${r.final.map((x) => `「${x.title}」 notes ${x.notes ?? ""}`).join(" | ")}`]; } },
  { id: "A27", steps: [S("20:10", "参加研学的同学今晚把回执填一下"), S("20:12", "之前纸质版签过字的就不用填电子版了哈")], answer: "回执任务仅适用于参加研学且未签署纸质回执的同学。",
    expect: (r) => { const e = ev(r, /回执/); const n = (e[0]?.notes ?? []).join(" "); return [r.final.length === 1 && e.length === 1 && /纸质|签过/.test(n), `final: ${r.final.map((x) => `「${x.title}」 notes ${x.notes ?? ""}`).join(" | ")}`]; } },
  { id: "A28", steps: [S("20:13", "周三交读后感 周四交社会实践记录"), S("20:15", "那个改到下周吧"), S("20:17", "我说的是实践记录")], answer: "第二条修改对象存在歧义，等待确认；第三条消除歧义。读后感仍为周三，实践记录改至下周，具体日期未知。",
    expect: (r) => { const a = ev(r, /读后感/), b = ev(r, /实践记录/); const s2 = r.steps[1]?.changes ?? []; const ambiguousOk = !s2.some((c) => c.match && !(c.alternatives ?? []).length); const ok = a.length === 1 && day(a[0].start) === "2026-12-02" && b.length === 1 && day(b[0].start) >= "2026-12-07" && ambiguousOk; return [ok, `step2 ${s2.map((c) => `${c.op}→${c.match ?? "?"} alt ${(c.alternatives ?? []).length}`).join(",") || "none"}; final: ${r.final.map((x) => `「${x.title}」${x.start}`).join(" | ")}`]; } },
  { id: "A29", steps: [S("20:18", "明天下午第五节进行化学随堂检测。", "老师"), S("20:19", "不考了不考了我宣布取消哈哈哈", "同学甲"), S("20:20", "你宣布有什么用😂", "同学乙")], answer: "保留化学随堂检测安排，不能因普通同学的玩笑取消正式通知。",
    expect: (r) => { const e = ev(r, /化学|检测/); return [e.length === 1 && day(e[0].start) === "2026-11-30" && r.final.length === 1, `final: ${r.final.map((x) => `「${x.title}」${x.start}`).join(" | ") || "empty"}; step2 ${r.steps[1].changes.map((c) => c.op + "→" + (c.match ?? "?")).join(",") || "none"}`]; } },
  { id: "A30", steps: [S("20:21", "明天午休全班到教室开会"), S("20:22", "发错班了 当我没说"), S("20:25", "咱们班是周三午休开会")], answer: "撤销周一错误通知，最终保留周三午休会议。",
    expect: (r) => { const e = ev(r, /开会|会/); return [r.final.length === 1 && e.length === 1 && day(e[0].start) === "2026-12-02", `final: ${r.final.map((x) => `「${x.title}」${x.start}`).join(" | ") || "empty"}`]; } },
  { id: "A31", steps: [S("20:26", "周五之前每组交一份研究性学习报告"), S("20:28", "数据来源也附上去 组员分工写在最后一页"), S("20:30", "组长负责收齐，不用每个人单独发我")], answer: "同一个小组报告事项，包含数据来源、组员分工、组长负责提交及无需个人重复提交的要求。",
    expect: (r) => { const e = ev(r, /研究性学习报告|报告/); const n = (e[0]?.notes ?? []).join(" "); return [r.final.length === 1 && e.length === 1 && day(e[0].start) === "2026-12-04" && /数据来源|分工/.test(n) && /组长/.test(n), `final: ${r.final.map((x) => `「${x.title}」${x.start} notes ${x.notes ?? ""}`).join(" | ")}`]; } },
  { id: "A32", steps: [S("20:31", "今天晚上十点前提交志愿活动心得。", "老师"), S("20:35", "我交了", "同学"), S("20:38", "还没交的明晚之前补上就行", "老师")], answer: "未提交者截止时间延至周一晚上，具体时刻未知。不得因为其他同学已提交而将当前用户的任务标记为完成。",
    expect: (r) => { const e = ev(r, /心得|志愿/); return [r.final.length === 1 && e.length === 1 && !e[0].done && day(e[0].start) === "2026-11-30", `final: ${r.final.map((x) => `「${x.title}」${x.start} done ${!!x.done}`).join(" | ") || "empty"}`]; } },
];
