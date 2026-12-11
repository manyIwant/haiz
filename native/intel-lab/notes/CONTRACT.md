# `haiz-note/1` · 笔记照片进入学习页的接口

学习页（App 线程负责）只需要依赖这一份数据结构，不需要知道识别用的是哪个模型。识别引擎、核对规则和课件生成以后都可以替换，这个结构保持不变；破坏性变更时升级为 `haiz-note/2`，学习页同时读两个版本至少一个学期。

生产者：`pipeline/index.mjs → understand(ocrLines, { size, ocr, judge })`。纯函数，无网络，无模型调用，0.2 ms 级（测试集 p50）。

## 1. NoteDoc

```ts
type Quad = [[number, number], [number, number], [number, number], [number, number]]; // 原图像素坐标，顺时针

interface NoteDoc {
  schema: 'haiz-note/1';
  createdAt: string | null;
  image: { w: number; h: number } | null;        // 原图尺寸；原图本身由 App 存（本机），这里只存坐标
  engine: { ocr: string; pipeline: string };     // 例：'PP-OCRv5 mobile (onnxruntime-web)'、'notes-b1'
  subject: { value: Subject; origin: 'organized'; margin: number };   // 按用词整理，margin 小说明拿不准
  chapter: { text: string; origin: 'recognized'; line: number } | null;
  blocks: Block[];          // 照片上的每一个逻辑行（含旁注），阅读顺序
  knowledge: KnowledgePoint[];
  supplied: Supplied[];     // HAIZ 补充的知识，永远单独列出
  review: ReviewItem[];     // Level 2
  objects: KOMatch[];       // Level 3：匹配到的 HAIZ Teach 知识对象，按分数排序
  function: { from: string; fn: 'quad' | 'lin' | 'inv' | 'abs' | 'cube'; a?: number; hh?: number; k?: number; kk?: number } | null;
  toCheck: string[];        // 需要学生看一眼的 knowledge id
  level: 0 | 1 | 2 | 3;     // 本页实际达到的层级
}

interface Block {
  id: string; n: number; kind: Kind; aside: boolean;
  text: string; conf: number; origin: 'recognized';
  rows: { text: string; quad: Quad }[];     // 一行笔记可能折成多行
  frags: { text: string; quad: Quad }[];    // 旁边没读成行的零散字符（常见于分式、上下标）
}

type Kind = 'heading' | 'definition' | 'formula' | 'equation' | 'value' | 'example' | 'method'
          | 'pitfall' | 'question' | 'relation' | 'concept' | 'text';

interface KnowledgePoint {
  id: string; block: string; line: number; kind: Kind;
  text: string;                                   // 原样引用识别结果，从不改写
  origin: 'recognized' | 'me';                    // 'me'：学生改过
  conf: number;
  check: Check | null;
  flags: { code: 'low_conf' | 'fragments'; msg: string }[];
}

interface Check {
  status: 'verified' | 'consistent' | 'definition' | 'mismatch' | 'unreadable' | 'unchecked';
  reason: string;                                  // 一句可以直接显示给学生的话
  supplied?: { text: string; source: string };    // mismatch 时可能附带的常见写法
}

interface Supplied { for: string; text: string; source: string; origin: 'supplied' }
interface ReviewItem { type: 'cloze' | 'recall' | 'formula' | 'judge' | 'open' | 'redo'; q: string; a: string | null; from: string[] }
interface KOMatch { ko: string; course: string; score: number; evidence: string[] }
```

## 2. 四类内容的区分（B04）

| 类别 | 在数据里 | 学习页应当 |
|---|---|---|
| 照片上直接识别的 | `knowledge[].origin = 'recognized'`，`block` 指回原图 `rows[].quad` | 原样显示；点一下高亮原图位置 |
| 整理得到的 | `subject`、`chapter`、`kind`、`review`、`objects`、`function` | 用「整理」的语气，不当作学生写的话 |
| 系统补充的 | `supplied[]`，每条带 `source` | 单独一块，写明「不是你写的」与出处 |
| 需要确认的 | `toCheck`；`check.status ∈ {mismatch, unreadable}` 或 `flags` 非空 | 放在最前，点开就是原图那一块 |

## 3. 不变式（测试里检查）

1. `knowledge[].text` 一定等于某个 `blocks[].text`，或者是学生改过的（`origin: 'me'`）。程序从不替学生改字。
2. 公式、方程式、数值有疑问时只会得到 `mismatch` / `unreadable` 和原因，不会被静默改正。
3. `supplied` 只在 `check.status = 'mismatch'` 且存在同符号的标准形式时出现，并带来源。
4. `review` 只从没有 flag、核对没有问题的要点生成。
5. 课件（`pipeline/course.mjs → personalize`）只改动已审核课程的 `initial` 参数和新增的第一节；参数必须在课程作者给出的实验台范围内，否则保留原参数并说明原因。笔记文字进入课件前全部转义。

## 4. 学习页接入建议

- **入口**：学习页的「课堂记录」只有一个拍照入口，和 Afterword IV 错题本共用（批改过的卷子交给错题本，其余交给笔记）。
- **状态**：识别中 → 已整理（N 条，M 条要看一眼）→ 已确认。不用虚假的思考动画；每一步都有真实耗时。
- **失败**：OCR 失败保留照片；整理失败保留识别文字；课件失败保留笔记和复习。永远不要求重拍。
- **保存**：NoteDoc 存在身份记录里（`records(identity_id, kind='notes')`），原图沿用 Native 004 的本机 JPEG 存法。
- **复习**：`review` 可以并入错题本同一套「红墨褪色」节奏，不另做积分。
