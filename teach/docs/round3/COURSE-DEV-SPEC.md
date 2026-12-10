# 活的课本 · 课程开发规范（Round 03）

本规范在 [`../COURSE-PROTOCOL.md`](../COURSE-PROTOCOL.md)（课程数据格式）和 [`../KNOWLEDGE-OBJECT.md`](../KNOWLEDGE-OBJECT.md)（知识对象接口）的基础上，补充本轮新增的书页题目块、教学闭环、三条渲染路径和验收方法。三个样章（`free-fall`、`contour-terrain`、`cell-organelles`）就是按这份规范写的，可以直接对照。

## 1. 先核实，再动笔

1. **定教材版本与章节。** 在 `textbook` 里写清 `edition`、`location`，并在 `checked` 里如实写“核对到哪一步”。例如：“节名按公开教学资源核对；正文与页码未逐页比对。”
2. **海南有多个版本时要写明。** 例如地理有中图版、生物有苏教版和北师大版，没核实的就写“未核实”。
3. **不编进度。** 找不到可靠的校内教学进度，就写“未找到”，不要猜。
4. **范围不符就调整或标注。** 例如“地形剖面图”属于初中七上内容，本章就标为复习与拓展。
5. **`standard` 写课程标准原文**，不要改写。

## 2. 版权

- 不复制教材的正文、例题和插图。所有文字重新撰写，所有图由知识对象生成。
- 用到实验数据或原始研究时，在 `sources` 里写到作者、年份、期刊。
- 示意图要在 `simplifications` 里写清哪些是示意、哪些按比例、放大了哪些。

## 3. 教学闭环（每章六步）

| 步骤 | 在课程里的落点 | 样章示例（自由落体） |
|---|---|---|
| 问题 | 第一个节点的正文和 `predict` | 重的物体下落一定更快吗？ |
| 理解 | 中间节点的正文、活字、视图切换 | 频闪照片、v–t 图 |
| 实验 | `figure.play`、书页上的 `fill` 块、实验台 `explore` | 先算，再放手 |
| 观察 | `check` 块（看图作答），`record` 记录表 | 一半高度用了多少时间 |
| 归纳 | `write` 块（用自己的话） | 自由落体的条件与规律 |
| 应用 | `check` 块（新情境） | 20 m 落地速度；1∶4∶9 |

## 4. 书页上的题目块 `node.blocks[]`

| 类型 | 写法 | 渲染 | 答案存放 |
|---|---|---|---|
| `fill` | `html` 中用 `{{name}}`，加宽写成 `{{name\|wide}}` | 下划线输入框 | `store.answers['<node>.<name>']` |
| `write` | `id`、`prompt`、`rows` | 多行文本框（支持输入法） | `store.answers['<node>.<id>']` |
| `check` | `id`、`q`、`options`、`answer`、`explain` | 选项，点选后显示解析 | 同上 |
| `compare` | `of`（对照哪个 fill）、`model`、`unit`、`digits` | “你写 …，模型 …，相差 …%” | 实时计算，不存 |

`compare` 的模型写在课程的 `evaluate` 里：`evaluate: { landing: (state) => … }`。**模型必须和图用的是同一个计算函数**，不要另写一个近似公式。

## 5. 知识对象（KO）

- 接口：`mount(host, store)` 返回 `{ canvas, draw, resize, dispose, play, toggle, stepFrame, scrub }`。可选：`handle(k)` 返回可拖元素在画布上的位置，供自动审查按学生的方式操作。
- **同源**：所有表示（地图、立体、剖面）都从同一份模型数据画出来，切换视图只改权重。
- **数值检验**：每个新模型配一个 `tools/verify-*.mjs` 脚本，把正文和图上的说法逐条算一遍（参照 `verify-terrain.mjs` 的 15 项）。
- **尺寸防护**：画布可能以极小尺寸首次挂载，半径、比例要设下限（参照 `cell.js` 的守卫）。

## 6. 三条渲染路径都要能用

| 路径 | 何时启用 | 写课时要注意 |
|---|---|---|
| A 原生 | 浏览器支持 HTML-in-Canvas | 书页是真实 DOM。不要在书页里放嵌套 `<canvas>`（Chrome 158 缺陷），用 `<img>` |
| B 兼容 | 不支持时自动启用，或 `?surface=print` | 翻页时书页是印刷图，输入框里的字由 `syncLive` 补画 |
| C 平面 | 没有 WebGL 2 时自动启用，或 `?surface=flat`；手机竖屏用文档流堆叠 | 图版放在正文流里。不要依赖“立起”“跨页” |

## 7. 美术与动效

- 温暖、理性、安静：纸色、墨色、少量语义色（x 蓝、v 红、a 绿、t 金）。不用渐变、发光、卡片堆叠。
- 动效只表达因果：升起、连成、落下、翻过。时长 0.4–1.2 s，用弹簧或 smoothstep；尊重 `prefers-reduced-motion`。

## 8. 验收清单

- [ ] `node teach/tools/check-courses.mjs` 通过（`poll` 必须配 `predict`）
- [ ] `verify-*.mjs` 数值检验通过
- [ ] `node teach/tools/review-r3.cjs`：三条路径、手机、投影、输入法都通过
- [ ] `textbook.checked`、`simplifications`、`sources` 如实填写
- [ ] 在原生和兼容路径下各翻一遍整章，截图检查标签是否重叠
- [ ] 没测过的环境标“未验证”
