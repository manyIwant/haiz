// @ts-nocheck
// HAIZ POST · 构图：智能 / 自由 / 随机
// 规则负责品质，随机负责丰富，用户负责意义。每一枚的 spec 都可以原样复现。
import { rng, hashStr, moonPhase, INKSETS, MOTIFS, GROUNDS, LAYOUTS, fmt } from "./plate";

export const ENGINE = "haiz-post/0.3";
export const SERIES = {
  intaglio: { name: "第一辑「刻」", medium: "intaglio", layouts: ["vignette", "horizon", "emblem", "glyph", "bleed"], grounds: ["sky", "sea", "hills", "rays", "lathe", "night", "plain"] },
  riso: { name: "第二辑「孔」", medium: "riso", layouts: ["pattern", "emblem", "horizon", "glyph", "bleed"], grounds: ["rays", "grid", "hills", "sea", "plain"] },
  emboss: { name: "第三辑「压」", medium: "emboss", layouts: ["glyph", "emblem", "vignette"], grounds: ["plain"] },
  cyanotype: { name: "第四辑「晒」", medium: "cyanotype", layouts: ["emblem", "bleed"], grounds: ["plain"] },
};
// 每个系列偏好的主图（品质规则：压印要轮廓清楚的，蓝晒要能挡光的“物件”）
const PREF = {
  intaglio: Object.keys(MOTIFS),
  riso: ["sun", "leaf", "plane", "typhoon", "waves", "star", "banyan", "bell"],
  emboss: ["leaf", "key", "bell", "star", "sun", "plane"],
  cyanotype: ["leaf", "key", "ticket", "banyan", "palm", "plane"],
};
// 智能：从信的标题和正文里认出主题（只是候选，用户可以改）。全部在本机做，正文不离开设备，也不写进邮票的 spec
const KEYS = [
  [/考试|测验|期中|期末|成绩|月考|模考|考完|考场/, ["moon", "bell"], "考试"], [/实验|物理|单摆|摆|力学|电磁|楞次/, ["pendulum", "waves"], "物理"], [/化学|滴定|烧瓶|试管|原电池/, ["flask"], "化学"],
  [/生物|叶子|树叶|植物|标本|榄仁/, ["leaf"], "生物"], [/海边|看海|返校|开学|假期|暑假/, ["sun", "palm"], "返校"], [/台风|停课|大风/, ["typhoon"], "台风"],
  [/晚修|晚自习|夜里|熬夜|台灯|宿舍楼的灯/, ["lamp"], "晚修"], [/钥匙|宿舍/, ["key"], "宿舍"], [/车票|回家|周末|寒假/, ["ticket"], "回家"],
  [/流星|星星|天文|观测|毕业|高三/, ["star"], "星"], [/运动会|跑步|800\s*米|田径|晨跑/, ["sun"], "运动"], [/榕树|校门|老树/, ["banyan"], "校园"], [/椰子|海南|清补凉/, ["palm"], "海南"],
  [/回信|远方|未来的我|寄信/, ["plane"], "寄信"], [/铃声|下课|打铃/, ["bell"], "下课"],
];
/** title words count twice, body words once; the strongest theme wins, ties go to the earlier rule */
export function readLetter(title = "", body = "") {
  let best = null;
  KEYS.forEach(([re, m, tag], k) => {
    const g = new RegExp(re.source, "g");
    const t = (title.match(g) || []), b = (body.match(g) || []);
    const score = t.length * 2 + b.length;
    if (score && (!best || score > best.score)) best = { motifs: m, tag, score, word: (t[0] || b[0]), where: t.length ? "标题" : "正文", k };
  });
  return best ? best : { motifs: ["banyan"], tag: null, word: null, where: null };
}
export function readTitle(title = "") { const r = readLetter(title, ""); return { motifs: r.motifs, tag: r.tag }; }

export function daysBetween(a, b) { return a && b ? Math.max(1, Math.round((new Date(b) - new Date(a)) / 864e5)) : null; }

function base(letter, seed) { return { engine: ENGINE, seed, title: letter.title || "", send: letter.send || null, arrive: letter.arrive || null, days: daysBetween(letter.send, letter.arrive) }; }

// 智能：给出三个候选，每个都说明哪些是真实数据、哪些是艺术意象
export function smart(letter) {
  const seed0 = hashStr((letter.title || "") + (letter.send || ""));
  const { motifs, tag, word, where } = readLetter(letter.title, letter.body || "");
  const hour = letter.send ? (new Date(letter.send).getUTCHours() + 8) % 24 : 12;
  const night = hour >= 19 || hour < 6;
  const ph = letter.send ? moonPhase(letter.send) : null;
  const out = [];
  // 1 雕版：古典椭圆框；夜里寄出用“夜”墨
  out.push({ ...base(letter, seed0), series: "intaglio", layout: motifs[0] === "moon" || motifs[0] === "banyan" ? "vignette" : "horizon", ground: night ? "night" : motifs[0] === "sun" ? "sea" : "sky", motifs, ink: night ? 5 : seed0 % 5,
    why: [tag ? `主题“${tag}”：从${where}里的「${word}」认出的候选，可以改` : "没认出主题：用校门口的榕树", night ? `夜墨：寄出时间 ${String(hour).padStart(2, "0")} 点（实）` : "油墨：随机", ph != null && motifs.includes("moon") ? `月相：按寄出日 ${fmt(letter.send)} 计算（实）` : null].filter(Boolean) });
  // 2 孔版：满版图案或徽章
  out.push({ ...base(letter, seed0 + 1), series: "riso", layout: (seed0 >>> 3) % 2 ? "pattern" : "emblem", ground: "rays", motifs: [PREF.riso.includes(motifs[0]) ? motifs[0] : "plane"], ink: (seed0 >>> 5) % 4, why: ["版式与油墨：随机（艺术意象）", "叠色：Kubelka-Munk 模型"] });
  // 3 压印 或 蓝晒（物件类主题用蓝晒）
  const obj = ["key", "ticket", "leaf"].includes(motifs[0]);
  if (obj) out.push({ ...base(letter, seed0 + 2), series: "cyanotype", layout: "emblem", ground: "plain", motifs: [motifs[0]], ink: 0, why: [`物件：从${where}里的「${word}」认出的候选`, "未来半枚在路上每天多晒一点：曝光 = 真实天数"] });
  else out.push({ ...base(letter, seed0 + 2), series: "emboss", layout: "glyph", ground: "plain", glyph: (letter.glyph || (letter.title || "下").replace(/[给的我前一晚那天]/g, "")[0] || "下"), motifs: ["none"], ink: (seed0 >>> 2) % 4, why: ["字：取自标题的第一个实字，可以换", "压印：无色，光随手机倾斜"] });
  return out;
}

// 随机：一次“开包”。品质规则约束组合，种子保证可复现。
export function random(letter, seed) {
  const r = rng(seed); const keys = Object.keys(SERIES); const series = keys[Math.floor(r() * keys.length)]; const S = SERIES[series];
  const layout = S.layouts[Math.floor(r() * S.layouts.length)];
  const pool = PREF[series]; const m1 = pool[Math.floor(r() * pool.length)]; const m2 = r() < 0.3 ? pool[Math.floor(r() * pool.length)] : null;
  const ground = layout === "glyph" ? (r() < 0.5 ? "plain" : S.grounds[Math.floor(r() * S.grounds.length)]) : S.grounds[Math.floor(r() * S.grounds.length)];
  const glyphs = "下等好在光海风远晴念";
  return { ...base(letter, seed), series, layout, ground, motifs: layout === "glyph" ? [r() < 0.4 ? m1 : "none"] : [m1, m2].filter(Boolean), glyph: glyphs[Math.floor(r() * glyphs.length)], ink: Math.floor(r() * INKSETS[series].length), why: ["随机发现：组合受品质规则约束", `种子 ${seed}：同一个种子永远得到同一枚`] };
}

export function inkOf(spec) { const set = INKSETS[spec.series]; const i = ((spec.ink ?? 0) % set.length + set.length) % set.length; return set[i]; }
export function seriesName(spec) { return SERIES[spec.series].name; }
export { MOTIFS, GROUNDS, LAYOUTS, INKSETS };
