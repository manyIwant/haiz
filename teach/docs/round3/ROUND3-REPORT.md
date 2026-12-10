# HAIZ Teach · Round 03「活的课本 II」报告

分支：`claude/project-thread-xwxoay`，基于 PR 147 的 `experiment/teach-the-living-book`（基线提交 `fdbe39e`）。
入口：`teach/book.html`（翻页课本，本轮升级）、`teach/surface-lab.html`（新增，HTML-in-Canvas 实验台）。
生产版本没有改动：本轮只改了 `teach/` 目录。`lab/`、`lanren/`、站点首页等文件都没碰（可用 `git diff fdbe39e --stat -- . ':!teach'` 核对，结果为空）。

> 先说清限度：本报告里的所有浏览器测试，都是在云端容器里用 Chromium 158 无头模式和 **SwiftShader 软件渲染（没有 GPU）** 做的。“真实操作”指用 Playwright 发送真实的鼠标、键盘、触摸事件，以及通过 DevTools 协议模拟的输入法组合输入，不是真人学生。帧率和耗时只能用来比较不同路径，不能代表教室电脑或手机上的表现。Safari、iOS、安卓和 HAIZ App 容器都没有测过，下文一律标“未验证”。

---

## 1. 基线（先跑、先记录）

| 项目 | 结果 | 证据 |
|---|---|---|
| PR 147 的 `book.html` 能否打开 | 能。在 `fdbe39e` 上打开封面、自由落体节点页、翻页途中、翻页后、手机竖屏，五张都正常 | `baseline/01…05.jpg` |
| 基线翻页速度（软件渲染，1440×900，`?fixed=1`） | 一次按键翻页墙钟 16.6–17.1 s，23–24 帧，每帧 0.6–1.2 s | 本轮用同一脚本在临时 worktree 上测得，见 §6 |
| 基线的已知局限 | 书页是“印刷”出来的图：翻页时把 DOM 重新画进 2D 画布，输入框里的字和图标会丢失；活的部分在 CSS 3D 层里浮在纸上 | `print.js`，以及 §7 的新旧对比 |

## 2. HTML-in-Canvas 技术研究（只用真实接口）

资料：
- Chrome 博客 [HTML-in-Canvas updates: Iterating toward a better Web API](https://developer.chrome.com/blog/html-in-canvas-ot-changes)、[origin trial 介绍](https://developer.chrome.com/blog/html-in-canvas-origin-trial)
- [Technical concepts](https://developer.chrome.com/docs/web-platform/html-in-canvas/concepts)
- WICG 提案仓库 [WICG/html-in-canvas](https://github.com/WICG/html-in-canvas)
- three.js r187 的 `HTMLTexture` 源码

**每个接口都在本机 Chromium 158.0.8127.88 上逐一探测过原型**（`teach/js/surface/caps.js`），不靠文档推断。

| 接口 | 用途 | 本机实测 |
|---|---|---|
| `<canvas content="drawable">` + 子元素 `drawable` 属性 | 子元素照常排版，但画进画布 | 支持，无需实验开关 |
| `canvas.onpaint`（`changedElements`）、`canvas.requestPaint()` | 子元素重绘时通知 | 支持 |
| `ctx.drawElementImage(el, …)` | 2D 画布里画元素 | 支持；2D 时命中测试随 ctx 变换自动同步 |
| `gl.texElementSubImage2D(target, level, x, y, el, {sx,sy,swidth,sheight,width,height})` | 把元素（或其中一块）上传到 WebGL 纹理 | 支持（`length` = 5）；按目标尺寸重新栅格化，字是清晰的，不是放大位图 |
| `canvas.updateElementGeometry(el, {canvasTransform: DOMMatrix})`、`clearElementGeometry`、`getElementTransform` | 告诉浏览器元素在画布上的位置，用于命中测试、焦点、选区 | 支持；**没设几何之前元素收不到指针事件**；接受带透视的 4×4 矩阵 |
| `captureElementImage` | 截取元素图像 | 存在，本轮未使用 |

几个关键结论：

1. **three.js `HTMLTexture` 用不了。** r187 的实现针对的是旧形态（`layoutsubtree` 属性加 `texElementImage2D`），在 Chrome 157+ 的正式形态上不工作。仓库里的 three 是 r170。所以本轮自写了一个约 200 行的适配层 `teach/js/surface/html-surface.js`：用 `texStorage2D` 分配带 mip 的 SRGB 纹理，通过 three 的 `renderer.properties` 注入，按脏矩形做局部上传。
2. **坐标映射。** 平放的页是平面，一个投影矩阵就精确：屏幕 × 投影 × 视图 × 世界 × 元素（z 行列置单位），见 `planeMatrix()`。
3. **曲面上的事件。** 浏览器只接受一个 4×4 矩阵，曲面没法一次性描述。做法是**切平面跟随**：每次 pointermove 时，把几何设成指针下方那一点的切平面。实测误差见 `data/hit-accuracy.json`（页面 540×724 px，误差单位是页面 px）：

   | 翻起程度 | 切平面跟随 最大误差 | 整页当平面 最大误差 |
   |---|---:|---:|
   | 0（平放） | 0.24 | 0.24 |
   | 0.25 | 0.24 | 7.79（p95 6.58） |
   | 0.45 | 0.24 | 253（3 个点落空） |

   课本里翻页途中的纸不接受输入（落定后才接受），所以书本只用平面矩阵；切平面跟随用在 Surface Lab 弯着的页上。
4. **输入法、选区、焦点。** 这些都由浏览器原生处理，因为元素是真的 DOM。Surface Lab 和课本里都测过：用 CDP 模拟拼音组合输入后上屏、双击选词、点击聚焦。结果见 §5。
5. **纹理更新成本（SwiftShader）。** 整张 1536² 上传约 37 ms，局部矩形约 0.7 ms。所以要按脏矩形上传，脏区超过 45% 才整张传。
6. **发现的 Chrome 158 缺陷。** drawable 子树里嵌套的 `<canvas>` 在纹理中会以错误的偏移被裁剪，`<img>` 没有这个问题。课本里图版在翻页时的“印刷版”因此改成由离屏画布生成 JPEG，放进 `<img>`。这个缺陷尚未向 Chromium 报告，建议附最小复现后提交。

## 3. 架构与统一内容模型

```
Textbook ─ Chapter(course) ─ Spread ─ Page(leaf L/R) ─ Block(prose · fill · write · check · compare · predict)
                                  └─ Surface(plate) ─ Illustration / Experiment = 知识对象 KO（同一 store）
                                                     Question / Observation → store.answers / records
Renderer:  A native（HTML-in-Canvas） | B print（兼容，Round 02 路径） | C flat（平面阅读）
```

- 状态只有一份：`store`，按课程保存在 `localStorage['haiz-teach:<courseId>']`，`book.html` 和 `lesson.html` 共用。三种渲染路径读写的都是这一份。
- 路径选择：`chooseSurface()` 先检测接口，`?surface=native|print|flat` 可以强制。WebGL 2 不可用时先探测，再安静地改成平面阅读，不让 three.js 报错。
- 书页上的题目块：`teach/js/book/blocks.js`。课程文件里写 `blocks`，书页渲染成真实的 `<input>`、`<textarea>` 和选项；`compare` 块按 `course.evaluate[model]` 把学生的预测和模型对照。
- 知识对象接口（KO）沿用 Round 01/02，新增可选的 `handle(k)`，供测试按学生的方式找到可拖的端点。

## 4. 五类交互：落在哪里

| 交互 | 课本里的例子 | 状态 |
|---|---|---|
| 活的插图 | 自由落体图版、地形图版、细胞图版，在书页上直接播放、暂停、单帧、拖时间轴 | 已实现，并经真实操作测过 |
| 纸上的实验 | 自由落体“先算，再放手”：在书页上填 t、v，按播放后自动和模型对照 | 已实现，并经真实操作测过 |
| 同源分层变换 | 等高线 → 分层升起 → 连成地面 → 剖面；细胞切面 → 立体切片 → 膜层数着色 → 分泌路线。同一份数据、同一个 store | 已实现 |
| 可操作的正文 | 正文活字（拖数字改图）沿用 Round 02；本轮书页上的正文可以选中和复制，术语可展开注释（Surface Lab） | 已实现 |
| 局部空间展开 | 图版“立起”、“跨页”沿用 Round 02；Surface Lab 里的等高线从纸面沿法线升起 | 已实现；课本内的“沿纸法线升起”只在 Surface Lab 做了，课本没接入 |

## 5. Phase E 独立审查（真实操作）

脚本：`teach/tools/review-r3.cjs`，结果在 `data/review.json`，截图在 `review/`。

REVIEW_TABLE

### 审查中发现并返工的问题

| 问题 | 原因 | 修改 |
|---|---|---|
| 书页图版上拖剖面端点，端点跳到山的另一侧 | 反投影按“猜高程→解平面”迭代，倾斜视图里同一屏幕点能碰到山前和山后两处地面，迭代跳到后一处 | `terrain.js` `unproject()` 改为从被拖端点当前位置出发的阻尼牛顿迭代，拖动沿地面连续 |
| 手机竖屏：正文溢出屏幕，填空被下一页挡住、点不中 | 原生路径给书页加了 `width:540px` 的行内样式和 `position:absolute`，书页搬进手机的文档流后仍然生效，两页叠在一起 | 原生书页样式只在画布内生效（`#gl > .bk-leaf.hic`），文档流里的书页宽高强制 `auto` |
| 手机工具条“平面”按钮被挤出屏幕 | 本轮新增了按钮 | 手机上隐藏“跨页”（W 键仍可用） |
| 没有 WebGL 时控制台报错 | 先构造 three 渲染器才发现失败 | 先在临时画布上探测 WebGL 2 |
| 测试本身的问题：双击段落正中会落在两行之间 | 测试点选得不好，不是产品缺陷（双击标题能选中“应用”） | 改为双击段落第一行 |

### 已知但未修

- **软件渲染下翻页很慢**：一次翻页约 15–18 s。原因是每帧 0.6–1 s，而动画的时间步有上限。基线（PR 147）在同一台机器上同样约 17 s，原生路径并没有让它变慢（§6）。真机表现**未验证**。
- 地形图版上，“陡坡”标签和“鞍部”标签在默认视角下有轻微重叠。
- Chrome 158 嵌套 canvas 的裁剪缺陷：已绕开，未上报。

## 6. 性能（真实数据，全部为 SwiftShader 软件渲染）

PERF_TABLE

## 7. 新旧对比

| | 基线（PR 147，兼容路径） | 本轮（原生路径） |
|---|---|---|
| 书页是什么 | 画进 2D 画布的“印刷图”，再贴到 3D 纸上 | 真实 DOM 由浏览器直接栅格化成纹理 |
| 翻页时输入框里的字 | 印刷时丢失，或者要逐个手工补画 | 跟着纸一起弯，原样保留 |
| 在纸上打字、选字、输入法 | 落定后切回 CSS 3D 层里的 DOM 才可以 | 直接在纸上；命中测试用浏览器原生几何 |
| 每帧 JS 渲染耗时 | ≈ 150 ms（印刷与合成） | ≈ 5–7 ms |
| 不支持的浏览器 | — | 自动退回兼容路径，再退回平面阅读 |

截图：`review/07-print-midturn.jpg`（兼容）对照 `compare/native-midturn.jpg`（原生）。录屏：`recordings/r3-write.mp4` 对照 `recordings/r3-write-print.mp4`。

## 8. 浏览器兼容矩阵

| 环境 | 原生 A | 兼容 B | 平面 C | 状态 |
|---|---|---|---|---|
| Chromium 158 桌面（Linux，无头，SwiftShader） | ✓ 自动启用 | ✓ `?surface=print` | ✓ `?surface=flat` | 已验证 |
| 同上，删除 `texElementSubImage2D`（模拟不支持 HTML-in-Canvas 的浏览器） | — | ✓ 自动启用 | — | 已验证（模拟） |
| 同上，WebGL / WebGL 2 返回 null（模拟没有 WebGL） | — | — | ✓ 自动启用 | 已验证（模拟） |
| Chromium 158 手机视口（390×844，触摸） | 文档流堆叠 | — | — | 已验证（模拟） |
| Chromium 158 投影视口（1920×1080，授课模式） | ✓ | — | — | 已验证 |
| 桌面 Chrome 157+ 真机（有 GPU） | 预期 A | | | 未验证 |
| Edge 157+ | 预期 A（同内核） | | | 未验证 |
| Safari / iOS Safari | 预期 B（未实现 HTML-in-Canvas） | | | 未验证 |
| 安卓 Chrome | 预期 A | | | 未验证 |
| 安卓 WebView、微信内置浏览器 | 预期 B 或 C | | | 未验证 |
| HAIZ App 容器 | 未知 | | | 未验证 |
| 教室一体机 | 未知 | | | 未验证 |

## 9. 课程依据与授权记录

**教材版本核实**（海南普通高中，2019 年起新教材）：

| 学科 | 本轮章节 | 依据 | 核实程度 |
|---|---|---|---|
| 物理 | 人教版 2019《物理 必修 第一册》第二章第 4 节“自由落体运动” | 教材目录 | 章节名称已核对；正文、页码未逐页比对。海南部分学校可能使用鲁科版或沪科版，未核实 |
| 地理 | 人教版 2019《地理 必修 第一册》第四章第二节“地貌的观察” | 华南师范大学附中公开教学设计，注明“选自人教版地理必修第一册第四章第二节” | 等高线判读山峰、山脊、山谷、鞍部在本节范围内；**地形剖面图在本节中未见明确要求**，它在初中七上“地形图的判读”首次学习，本章作为复习与拓展标注。中图版对应章节未核实 |
| 生物 | 人教版 2019《生物学 必修 1》第 3 章第 2 节“细胞器之间的分工合作” | 多家公开教学资源的节名 | 节名已核对；苏教版、北师大版未核实 |

- **校内教学进度**：没有找到可靠的海南学校进度数据，本轮没有按进度排序，也没有编造进度。
- **课程标准**：三章都引用了《普通高中课程标准（2017 年版 2020 年修订）》的对应条目，原文写在各课程文件的 `standard` 字段里。
- **版权**：课本正文、例题、插图都**没有复制**。所有文字是重新撰写的教学文本；地形是为教学设计的虚构丘陵，经 `verify-terrain.mjs` 15 项数值检验；细胞几何由程序生成，是示意图；分泌蛋白 3/17/117 min 的时间引自 Jamieson & Palade (1967) 原始研究的大致值。每章的 `simplifications` 和 `sources` 字段逐条列出了简化和出处，书末“简化与来源”页会显示。
- 字体沿用 Round 02 自建的 HAIZ Serif、HAIZ Hand（来源与授权见 Round 02 报告）。

## 10. 课程开发规范

见 `COURSE-DEV-SPEC.md`。

## 11. Hairline Skill 建议

1. **`haiz-course-author`**：从课程标准条目和教材节名出发，生成 `haiz-teach-course/1` 课程骨架，含六步闭环、`textbook.checked`、`simplifications`、`sources` 和 `blocks`。最后跑 `check-courses.mjs`。
2. **`haiz-ko-verify`**：给新的知识对象写数值检验脚本（参照 `verify-terrain.mjs`、`verify-models.mjs`），把“图上说的”和“模型算的”对上。
3. **`haiz-book-review`**：按 `review-r3.cjs` 的方式做真实操作审查：原生、兼容、平面三条路径，手机，投影，输入法。每项都写进 JSON，并附截图。
4. **`html-in-canvas-adapter`**：记录本轮踩过的接口细节（几何设置之前没有命中、嵌套 canvas 缺陷、three r187 的形态不符、脏矩形阈值），供其他 HAIZ 页面复用 `html-surface.js`。

## 12. 没有完成的（不标为完成）

- 真机测试：教室一体机、iPad、安卓平板、手机、HAIZ App 容器，全部**未验证**。
- 真人学生、教师测试：没有做。
- 课本内“沿纸面法线升起”的立体展开只在 Surface Lab 实现，没有接入翻页课本。
- 嵌套 canvas 的 Chromium 缺陷没有上报。
- 线上预览：见 PR 说明。
