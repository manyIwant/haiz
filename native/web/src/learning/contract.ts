/**
 * Substance · 学习对象契约 (the learning-object contract), version 1.
 *
 * The one stable interface between HAIZ Intelligence (photo of class notes → knowledge → courseware)
 * and the App's 学习 page. Intelligence may change models, pipelines and training at will; as long as
 * it emits objects that pass `accept()`, the App shows them correctly. The App never needs a model to
 * be finished to be designed against this: demo objects use the same shape.
 *
 * Principles carried over from 收件 (inbox), so the student sees one grammar of certainty:
 *  - every claim points back at its evidence (a span of OCR text or a region of the photo);
 *  - origin says who said it (师 teacher / 我 me / 智 inferred); inferred content is drawn as a guess
 *    until the student confirms it, and is never counted as "learnt" by itself;
 *  - confidence is coarse (sure / likely / unsure), because a decimal pretends to precision a
 *    small on-device model does not have.
 *
 * The loop it serves: 课堂记录 → 知识整理 → 复习 → 练习 → 实验与交互理解.
 */

export const LEARNING_CONTRACT = 1;

export type Origin = "teacher" | "me" | "inferred";
export type Confidence = "sure" | "likely" | "unsure";

/** Where a claim came from: a span of recognised text, a rectangle of the source image, or both. */
export type Evidence = {
  /** id of the LearningSource it points into */
  source: string;
  /** character offsets into source.text, [start, end) */
  span?: [number, number];
  /** normalised rectangle on source.image, each 0…1: x, y, w, h */
  box?: [number, number, number, number];
};

/** The raw thing a student captured. The App keeps it; Intelligence reads it. */
export type LearningSource = {
  id: string;
  kind: "photo" | "text" | "share";
  /** when it was captured (ISO) */
  at: string;
  /** recognised text (OCR or pasted), if any */
  text?: string;
  /** a local reference to a ≤ 720 px JPEG; never a remote URL, never the full-resolution photo */
  image?: string;
};

/** Which lesson an object belongs to: subject always, the rest when known. */
export type LessonRef = { subject: string; topic?: string; date?: string; period?: number };

type Base = {
  /** stable id from the producer; re-sending the same id replaces the object */
  id: string;
  contract: typeof LEARNING_CONTRACT;
  lesson: LessonRef;
  title: string;
  origin: Origin;
  confidence: Confidence;
  evidence: Evidence[];
  /** ISO time it was produced */
  createdAt: string;
  /** the student has looked at it and kept it (an inferred object becomes `me` when confirmed) */
  confirmed?: boolean;
  /** demo content is labelled as such everywhere it appears */
  demo?: boolean;
};

/** 课堂记录: the student's own notes, cleaned up, in the order they were written. */
export type NoteObject = Base & { kind: "note"; body: string; pages?: number };

/** 知识整理: one idea a student should be able to say back. */
export type ConceptObject = Base & {
  kind: "concept";
  /** one or two sentences, in the student's register */
  statement: string;
  /** a formula in plain text or TeX, if the idea has one */
  formula?: string;
  /** ids of concepts it builds on */
  dependsOn?: string[];
};

/** 练习: a question to redo (from a marked paper, a textbook, or generated and flagged as such). */
export type PracticeObject = Base & {
  kind: "practice";
  prompt: string;
  /** concept ids this question exercises */
  concepts: string[];
  /** answers are hidden until the student has tried; generated answers are always `inferred` */
  answer?: string;
};

/**
 * 交互课件: something to manipulate. Never arbitrary code: it names one of the App's own simulators
 * and gives it parameters, so a model cannot ship script into the App.
 */
export type CoursewareObject = Base & {
  kind: "courseware";
  sim: "pendulum" | "field" | "lens";
  params?: Record<string, number>;
  /** what to try, in one line ("把磁铁从上方插入，看电流计往哪边偏") */
  prompt: string;
  concepts: string[];
};

export type LearningObject = NoteObject | ConceptObject | PracticeObject | CoursewareObject;
export type LearningKind = LearningObject["kind"];

export type Rejection = { ok: false; why: string };
export type Accepted = { ok: true; obj: LearningObject };

const SIMS = new Set(["pendulum", "field", "lens"]);
const ORIGINS = new Set(["teacher", "me", "inferred"]);
const CONF = new Set(["sure", "likely", "unsure"]);
const str = (v: unknown, max = 4000): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;

/**
 * Checks an object coming from Intelligence (or anywhere else) before the App stores it.
 * Rules the App enforces regardless of what the producer claims:
 *  - an inferred object without evidence is rejected: nothing appears that cannot be pointed at;
 *  - an inferred object can never arrive `confirmed` or `sure`: only the student confirms;
 *  - courseware names a built-in simulator; anything else is rejected;
 *  - images are local references, not URLs.
 */
export function accept(raw: unknown, sources: ReadonlyMap<string, LearningSource> = new Map()): Accepted | Rejection {
  const o = raw as Partial<LearningObject> | null;
  if (!o || typeof o !== "object") return { ok: false, why: "不是对象" };
  if (o.contract !== LEARNING_CONTRACT) return { ok: false, why: `契约版本 ${String(o.contract)} 不支持` };
  if (!str(o.id, 120) || !str(o.title, 120)) return { ok: false, why: "缺少 id 或标题" };
  if (!o.lesson || !str(o.lesson.subject, 20)) return { ok: false, why: "缺少学科" };
  if (!ORIGINS.has(o.origin as string) || !CONF.has(o.confidence as string)) return { ok: false, why: "来源或把握程度无效" };
  if (!Array.isArray(o.evidence)) return { ok: false, why: "缺少依据" };
  if (o.origin === "inferred" && o.evidence.length === 0) return { ok: false, why: "推测的内容必须指得回原文" };
  for (const e of o.evidence) {
    if (!e || !str(e.source, 120)) return { ok: false, why: "依据没有来源" };
    const src = sources.get(e.source);
    if (sources.size && !src) return { ok: false, why: `依据指向不存在的来源 ${e.source}` };
    if (e.span) {
      const [a, b] = e.span;
      if (!(Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b > a)) return { ok: false, why: "依据的文字范围无效" };
      if (src?.text && b > src.text.length) return { ok: false, why: "依据超出原文" };
    }
    if (e.box && !(e.box.length === 4 && e.box.every((v) => typeof v === "number" && v >= 0 && v <= 1))) return { ok: false, why: "依据的图片区域无效" };
  }
  for (const s of sources.values()) if (s.image && /^(https?:|\/\/)/i.test(s.image)) return { ok: false, why: "图片必须保存在本机" };
  let obj: LearningObject;
  switch (o.kind) {
    case "note": if (!str((o as NoteObject).body, 20000)) return { ok: false, why: "笔记没有正文" }; obj = o as NoteObject; break;
    case "concept": if (!str((o as ConceptObject).statement, 400)) return { ok: false, why: "知识点没有表述" }; obj = o as ConceptObject; break;
    case "practice": if (!str((o as PracticeObject).prompt) || !Array.isArray((o as PracticeObject).concepts)) return { ok: false, why: "练习缺少题目或知识点" }; obj = o as PracticeObject; break;
    case "courseware": {
      const c = o as CoursewareObject;
      if (!SIMS.has(c.sim)) return { ok: false, why: `不认识的课件 ${String(c.sim)}，课件只能调用 App 自带的模拟器` };
      if (c.params && !Object.values(c.params).every((v) => typeof v === "number" && Number.isFinite(v))) return { ok: false, why: "课件参数只能是数字" };
      if (!str(c.prompt, 200)) return { ok: false, why: "课件缺少一句操作提示" };
      obj = c; break;
    }
    default: return { ok: false, why: `不认识的类型 ${String(o.kind)}` };
  }
  // only the student turns a guess into a fact
  if (obj.origin === "inferred") obj = { ...obj, confirmed: false, confidence: obj.confidence === "sure" ? "likely" : obj.confidence };
  return { ok: true, obj };
}

/** The student keeps an inferred object: it becomes theirs. */
export const confirm = <T extends LearningObject>(o: T): T => ({ ...o, origin: o.origin === "inferred" ? "me" : o.origin, confirmed: true });

/** The loop for one topic, in the order a student lives it. Empty steps are kept: they say what is missing. */
export const LOOP: { kind: LearningKind | "slip"; label: string }[] = [
  { kind: "note", label: "课堂记录" },
  { kind: "concept", label: "知识整理" },
  { kind: "slip", label: "复习" },
  { kind: "practice", label: "练习" },
  { kind: "courseware", label: "实验" },
];

export type TopicDesk = { subject: string; topic: string; objs: LearningObject[]; pending: number };

/** Groups objects by subject + topic; the topic with the most recent activity comes first. */
export function desks(objs: readonly LearningObject[]): TopicDesk[] {
  const m = new Map<string, TopicDesk & { last: number }>();
  for (const o of objs) {
    const k = `${o.lesson.subject}·${o.lesson.topic ?? ""}`;
    const d = m.get(k) ?? { subject: o.lesson.subject, topic: o.lesson.topic ?? "", objs: [], pending: 0, last: 0 };
    d.objs.push(o);
    if (o.origin === "inferred" && !o.confirmed) d.pending++;
    d.last = Math.max(d.last, Date.parse(o.createdAt) || 0);
    m.set(k, d);
  }
  return [...m.values()].sort((a, b) => b.last - a.last).map(({ last: _, ...d }) => d);
}
