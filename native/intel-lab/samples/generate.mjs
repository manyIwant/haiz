/**
 * Template families of fictional notices with gold answers known by construction. Families are
 * split whole: odd families → dev (used while writing rules), even families → test (held out,
 * different phrasings). Seeded, so the set is the same on every run (see samples/README.md).
 */
const now = "2026-11-27T20:00"; // Friday
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const SUBJ = { 物理: ["实验报告", "小卷", "练习"], 数学: ["练习册", "导数小卷", "学案"], 语文: ["周记", "作文", "古诗赏析"], 英语: ["作文", "周报", "完形练习"], 化学: ["学案", "实验报告"], 生物: ["导学案", "练习"], 历史: ["小论文", "提纲"], 地理: ["图册练习", "学案"] };
const DAYS = [["明天", "2026-11-28"], ["后天", "2026-11-29"], ["周一", "2026-11-30"], ["下周二", "2026-12-01"], ["周三", "2026-12-02"], ["下周四", "2026-12-03"], ["12月4日", "2026-12-04"], ["12月8号", "2026-12-08"], ["本周日", "2026-11-29"]];
const CLOCKS = [["下午三点", "15:00"], ["上午十点", "10:00"], ["晚上八点", "20:00"], ["下午4:30", "16:30"], ["早上七点半", "07:30"], ["中午12点", "12:00"], ["下午两点半", "14:30"]];
const ANCHORS = [["第二节课", "08:30"], ["第五节下课", "12:00"], ["晚一", "19:00"], ["大课间", "09:10"], ["第七节", "15:20"]];
const PLACES = ["报告厅", "体育馆", "302教室", "图书馆", "操场", "物理实验室", "音乐教室", "会议室"];
const RECS = ["课代表", "学委", "班长", "组长", "班主任"];
const AUDS = [["篮球队的同学", "篮球队"], ["参加合唱的同学", "合唱"], ["住校生", "住校生"], ["没交作业的同学", "没交作业"], ["选了物理的同学", "物理"], ["女生", "女生"]];
const EVERBS = ["开会", "集合", "排练", "参加讲座", "训练"];
const EXAMS = ["周测", "小测", "听写", "单元测验"];
const THINGS = ["校服", "计算器", "2B铅笔", "水杯", "草稿纸", "身份证", "直尺"];
const CHAT_A = ["哈哈哈哈哈", "收到收到", "好的", "今天食堂的鸡腿好好吃", "谁看到我的水杯了", "晚上开黑吗", "笑死，这个表情包", "+1", "老师辛苦了", "明天会下雨吗？", "有人一起去小卖部吗", "嗯嗯"];
const CHAT_B = ["ok", "谢谢老师", "绝了哈哈", "这题好难啊有没有人会", "外卖到了吗", "好家伙", "收到", "牛啊", "[表情]", "今天好冷", "求借一下笔记", "我先睡了"];
const sub = (r) => { const s = pick(r, Object.keys(SUBJ)); return [s, pick(r, SUBJ[s])]; };
const W = (d, t, dl) => `${d}${t ? " " + t : ""}${dl ? "<" : ""}`;

const FAMILIES = [
  // F1 dev · deadline homework, 把…交给
  (r, i) => { const [s, o] = sub(r), [dp, d] = pick(r, DAYS), rec = pick(r, RECS); return { text: `${dp}前把${s}${o}交给${rec}`, gold: { items: [["homework", o, s, W(d, null, true), null, rec, null]] } }; },
  // F2 test · 请于…前上交
  (r) => { const [s, o] = sub(r), [dp, d] = pick(r, DAYS), [cp, c] = pick(r, CLOCKS), rec = pick(r, RECS); return { text: `${s}${o}请于${dp}${cp}前上交，交给${rec}`, gold: { items: [["homework", o, s, W(d, c, true), null, rec, null]] } }; },
  // F3 dev · event
  (r) => { const [dp, d] = pick(r, DAYS), [cp, c] = pick(r, CLOCKS), p = pick(r, PLACES), v = pick(r, EVERBS); return { text: `${dp}${cp}在${p}${v}`, gold: { items: [["event", v.replace("参加", ""), undefined, W(d, c), p, null, null]] } }; },
  // F4 test · audience event
  (r) => { const [dp, d] = pick(r, DAYS), [cp, c] = pick(r, CLOCKS), p = pick(r, PLACES), v = pick(r, ["集合", "训练", "排练"]), [ap, a] = pick(r, AUDS.filter((x) => !/没交/.test(x[0]))); return { text: `${ap}${dp}${cp}到${p}${v}`, gold: { items: [["event", v, undefined, W(d, c), p, null, a]] } }; },
  // F5 dev · exam on an anchor
  (r) => { const [dp, d] = pick(r, DAYS.slice(0, 7)), [ap, a] = pick(r, ANCHORS), s = pick(r, Object.keys(SUBJ)), x = pick(r, EXAMS); return { text: `${dp}${ap}${s}${x}`, gold: { items: [["exam", x, s, W(d, a), null, null, null]] } }; },
  // F6 test · exam 定在 … 地点
  (r) => { const [dp, d] = pick(r, DAYS), [cp, c] = pick(r, CLOCKS), s = pick(r, Object.keys(SUBJ)), x = pick(r, EXAMS), p = pick(r, PLACES); return { text: `${s}${x}定在${dp}${cp}，地点${p}`, gold: { items: [["exam", x, s, W(d, c), p, null, null]] } }; },
  // F7 dev · homework without a deadline
  (r) => { const [s, o] = sub(r), n = 10 + Math.floor(r() * 80); return { text: `${s}${o}做到第${n}页`, gold: { items: [["homework", o, s, null, null, null, null]] } }; },
  // F8 test · homework without a deadline, another phrasing
  (r) => { const [s, o] = sub(r), a = 1 + Math.floor(r() * 9); return { text: `${s}：${o}第${a}-${a + 4}题，写完整过程`, gold: { items: [["homework", o, s, null, null, null, null]] } }; },
  // F9 dev · two or three items in one message
  (r) => { const [s1, o1] = sub(r); let [s2, o2] = sub(r); while (s2 === s1) [s2, o2] = sub(r); const [dp, d] = pick(r, DAYS), p = pick(r, PLACES), [cp, c] = pick(r, CLOCKS), rec = pick(r, RECS);
    const three = r() < 0.5;
    return { text: `${dp}前把${s1}${o1}交给${rec}，${s2}${o2}做到第${20 + Math.floor(r() * 30)}页${three ? `，周三${cp}在${p}开会` : ""}`,
      gold: { items: [["homework", o1, s1, W(d, null, true), null, rec, null], ["homework", o2, s2, null, null, null, null], ...(three ? [["event", "开会", undefined, W("2026-12-02", c), p, null, null]] : [])] } }; },
  // F10 test · numbered homework list for tonight
  (r) => { const ks = Object.keys(SUBJ).sort(() => r() - 0.5).slice(0, 2 + Math.floor(r() * 2)); const parts = ks.map((s) => [s, pick(r, SUBJ[s])]);
    return { text: "今晚作业：" + parts.map(([s, o], k) => `${k + 1}.${s}${o}`).join(" "), gold: { items: parts.map(([s, o]) => ["homework", o, s, "2026-11-27", null, null, null]) } }; },
  // F11 dev · reschedule with a distractor
  (r) => { const s = pick(r, Object.keys(SUBJ)), x = pick(r, EXAMS); let s2 = pick(r, Object.keys(SUBJ)); while (s2 === s) s2 = pick(r, Object.keys(SUBJ)); const [dp, d] = pick(r, DAYS.slice(2, 7));
    return { text: `${s}${x}改到${dp}`, events: [{ id: "g1", title: `${s}${x}`, subject: s, start: "2026-11-28T09:40" }, { id: "g2", title: `${s2}${x}`, subject: s2, start: "2026-11-28T09:40" }], gold: { items: [], changes: [["reschedule", "g1", d]] } }; },
  // F12 test · 原定…的…推迟到 / 取消
  (r) => { const s = pick(r, Object.keys(SUBJ)), x = pick(r, ["周测", "听写", "实验课", "讲座"]); const cancel = r() < 0.4; const [dp, d] = pick(r, DAYS.slice(3, 8));
    return { text: cancel ? `原定周一的${s}${x}取消` : `原定周一的${s}${x}推迟到${dp}`, events: [{ id: "g1", title: `${s}${x}`, subject: s, start: "2026-11-30T09:40" }, { id: "g2", title: `${s}作业`, subject: s, start: "2026-12-01T23:59" }], gold: { items: [], changes: [[cancel ? "cancel" : "reschedule", "g1", cancel ? null : d]] } }; },
  // F13 dev · chatter
  (r, i) => ({ text: CHAT_A[i % CHAT_A.length], gold: { irrelevant: true } }),
  // F14 test · chatter
  (r, i) => ({ text: CHAT_B[i % CHAT_B.length], gold: { irrelevant: true } }),
  // F15 dev · bring
  (r) => { const [dp, d] = pick(r, DAYS.slice(0, 5)), t1 = pick(r, THINGS); let t2 = pick(r, THINGS); while (t2 === t1) t2 = pick(r, THINGS); return { text: `${dp}记得带${t1}和${t2}`, gold: { items: [["bring", t1, undefined, W(d), null, null, null]] } }; },
  // F16 test · bring with an audience
  (r) => { const [dp, d] = pick(r, DAYS.slice(0, 5)), t1 = pick(r, THINGS), [ap, a] = pick(r, AUDS.slice(0, 2)); return { text: `${ap}${dp}带好${t1}`, gold: { items: [["bring", t1, undefined, W(d), null, null, a]] } }; },
];

export function generated(perFamily = 14, seed = 20261129) {
  const out = [];
  FAMILIES.forEach((f, fi) => {
    const r = rng(seed + fi * 7919);
    const seen = new Set();
    let k = 0, guard = 0;
    while (k < perFamily && guard++ < perFamily * 20) {
      const s = f(r, k);
      if (seen.has(s.text)) continue;
      seen.add(s.text);
      out.push({ id: `g${String(fi + 1).padStart(2, "0")}-${String(k + 1).padStart(2, "0")}`, family: fi + 1, split: (fi + 1) % 2 === 1 ? "dev" : "test", now, ...s });
      k++;
    }
  });
  return out;
}
