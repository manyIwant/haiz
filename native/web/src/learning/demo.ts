/** Demo learning objects for one lesson, in the exact shape Intelligence will send (演示). */
import { LEARNING_CONTRACT, type LearningObject, type LearningSource } from "./contract";

const NOTE_TEXT = "楞次定律：感应电流的磁场总要阻碍引起感应电流的磁通量的变化。增反减同。来拒去留。例3：磁铁N极向下插入线圈，线圈中电流方向（从上往下看）为逆时针。";
export const DEMO_SOURCES: LearningSource[] = [
  { id: "src-1211-p4", kind: "photo", at: "2026-12-11T11:12:00+08:00", text: NOTE_TEXT },
];
const at = "2026-12-11T11:14:00+08:00";
const lesson = { subject: "物理", topic: "楞次定律", date: "2026-12-11", period: 4 };
const span = (s: string): [number, number] => { const i = NOTE_TEXT.indexOf(s); return [i, i + s.length]; };
export const DEMO_LEARNING: LearningObject[] = [
  { id: "n-lenz", contract: LEARNING_CONTRACT, kind: "note", lesson, title: "楞次定律的三种表述", body: NOTE_TEXT, pages: 3, origin: "me", confidence: "sure", evidence: [{ source: "src-1211-p4" }], createdAt: at, confirmed: true, demo: true },
  { id: "c-lenz", contract: LEARNING_CONTRACT, kind: "concept", lesson, title: "阻碍磁通量的变化", statement: "感应电流产生的磁场，总是阻碍引起它的磁通量变化：不是阻止，而是减缓。", origin: "teacher", confidence: "sure", evidence: [{ source: "src-1211-p4", span: span("感应电流的磁场总要阻碍引起感应电流的磁通量的变化") }], createdAt: at, confirmed: true, demo: true },
  { id: "c-zfjt", contract: LEARNING_CONTRACT, kind: "concept", lesson, title: "增反减同", statement: "磁通量增加时，感应磁场与原磁场方向相反；减少时相同。", dependsOn: ["c-lenz"], origin: "inferred", confidence: "likely", evidence: [{ source: "src-1211-p4", span: span("增反减同") }], createdAt: at, demo: true },
  { id: "c-ljql", contract: LEARNING_CONTRACT, kind: "concept", lesson, title: "来拒去留", statement: "磁铁靠近线圈时受到斥力，远离时受到引力。", dependsOn: ["c-lenz"], origin: "inferred", confidence: "unsure", evidence: [{ source: "src-1211-p4", span: span("来拒去留") }], createdAt: at, demo: true },
  { id: "p-ex3", contract: LEARNING_CONTRACT, kind: "practice", lesson, title: "例 3 · 插入磁铁", prompt: "磁铁 N 极向下插入线圈，从上往下看，线圈中的感应电流是什么方向？", answer: "逆时针", concepts: ["c-lenz", "c-zfjt"], origin: "me", confidence: "sure", evidence: [{ source: "src-1211-p4", span: span("例3：磁铁N极向下插入线圈，线圈中电流方向（从上往下看）为逆时针") }], createdAt: at, confirmed: true, demo: true },
  { id: "w-field", contract: LEARNING_CONTRACT, kind: "courseware", lesson, title: "条形磁铁与线圈", sim: "field", prompt: "把磁铁从上方推进线圈再拉出，看电流方向在哪一刻翻转。", concepts: ["c-zfjt", "c-ljql"], origin: "inferred", confidence: "likely", evidence: [{ source: "src-1211-p4", span: span("磁铁N极向下插入线圈") }], createdAt: at, demo: true },
];
