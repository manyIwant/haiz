# 课程协议 `haiz-teach-course/1`

一节课就是一个 ES 模块 `courses/<id>.js`，它默认导出一个**纯数据**对象（除正文里的内联 HTML 外都可以写成 JSON）。结构定义在 [`course.schema.json`](course.schema.json)；`node tools/check-courses.mjs` 会检查视图名、投票、答案序号和 `data-set` 的 JSON 是否合法。

## 1. 顶层字段
| 字段 | 说明 |
|---|---|
| `schema` | 固定为 `haiz-teach-course/1` |
| `id` | 课程 id，也是 URL 参数 `?c=` 的值 |
| `subject` `title` `kicker` | 学科、课题、教材位置短语 |
| `textbook` | `edition` 版本、`location` 章节、`checked` **核对到哪一步**（必须如实写，例如“章节名称按目录核对；正文未逐页比对”） |
| `standard` | 课程标准原文 |
| `object` | 知识对象 id（`js/ko/registry.js`） |
| `legend` | `[语义键, 名称, 说明]`，语义键只能是 x / v / a / t / air |
| `initial` | 初始状态（会与对象的 `defaultState` 合并） |
| `views` | 命名视图 → 表示权重，例如 `diagram: { cam:1, side:1, ink:1 }` |
| `nodes` | 小节，见下 |
| `explore` | 实验台：`controls`、`views`、`record`、`tasks`，可选 `actions`、`resetView` |
| `simplifications` | **这节课做了哪些简化**：至少一条 |
| `sources` | 依据：教材、原始论文、数据来源 |

## 2. 小节 `nodes[]`
```js
{
  id: 'strobe',
  title: '频闪照片里的规律',
  figure: { view: 'strobe', state: { t: 0 }, play?: false },   // 读到这里时对象的样子
  read: ['段落 HTML', ...],                                    // 正文
  margin: ['页边批注', ...],
  predict?: { q, options: [..], answer: 1, explain },          // 先猜一猜（授课时就是投票题）
  teach: [                                                     // 授课步骤：一步一句话
    { say: '把每个像按时刻向右挪开。', view: 'unfold', state?: {...}, play?: true, poll?: true },
  ],
  ask?: ['可以问学生的问题'],
}
```
正文里可以用的标记：
| 标记 | 作用 |
|---|---|
| `<span class="live t" data-key="h" data-min data-max data-step data-digits>` | 可拖动的数值（颜色类表示语义） |
| `<span class="live pick" data-key="lanes" data-options='[[v,"标签"],…]'>` | 点击轮换的选项 |
| `<span class="act" data-view="unfold">` | 切换表示 |
| `<span class="act" data-set='{"h":5}' data-play>` | 设定参数并播放 |
| `<span class="m x">x</span>` | 数学变量，带语义颜色 |
| `<span class="term">` `<span class="source">` `<span class="quote-src">` | 术语、出处、引文 |

## 3. 写课的规则
1. **一节课一个知识对象**，所有图都是它的表示，不另外放插图。
2. **一步一句话**：`say` 不超过 20 个字，因为投影上要用大字。
3. **先猜后看**：每节课至少两道 `predict`，选项写的是学生常见的错误想法，不凑数。
4. **数字要有出处**：正文里的每个数值要么由模型实时计算，要么在 `sources` 里能找到。
5. **区分事实与解释**（历史尤其如此）：用“发现了 / 测得”与“认为 / 推测 / 可能”来区分。
6. **如实写简化**：比例、模型、时间压缩、未复原的东西都写进 `simplifications`。
7. **不写宣传语**：不写“沉浸式”“革命性”。

## 4. 新增一节课的步骤
1. 选择或新建知识对象（见 `KNOWLEDGE-OBJECT.md`）。
2. 复制一个最接近的课程文件，改写字段。
3. 在 `js/ko/registry.js` 的 `COURSES` 中登记。
4. `node tools/check-courses.mjs`。
5. 打开 `lesson.html?c=<id>`，在阅读、授课、实验三种模式下各走一遍。
6. 课程文字变了，就重新子集化字体：`python3 -I tools/build-fonts.py <字体源目录> .`。
7. 在 `index.html` 目录中加一行，并在 `sw.js` 的缓存清单里加上新文件。

## 5. 与 OpenMAIC 的关系（无后端）
OpenMAIC 由清华大学团队开源（仓库 THU-MAIC/OpenMAIC），用大模型生成多智能体课堂：AI 讲师讲述、智能体之间讨论、测验，以及 HTML 互动模拟，可以导出 `.pptx` 和交互式 `.html`。自托管需要运行 Node 服务，并配置至少一个大模型 API 密钥。

HAIZ Teach 是纯静态页面，没有后端，所以**没有集成 OpenMAIC 的运行时**。可行的接法有两种，都只停留在设计层面：
1. **嵌入**：OpenMAIC 的互动环节可以用 iframe 打开 `lesson.html?c=<id>#teach`。HAIZ 这边什么都不用改，状态仍保存在浏览器本地。
2. **转换**：把生成的讲稿逐句映射为 `nodes[].teach[]`（一句话、视图、状态），测验映射为 `predict`。这样讲稿驱动的是同一个知识对象，而不是一页静态幻灯片。

两种接法都**没有实现，也没有用 OpenMAIC 的真实输出测试过**。这里只记录可行性，不声称已经集成。

## 6. 版本
破坏性变更时把 `schema` 升级为 `/2`，运行时同时支持两个版本，过渡期至少一个学期。
