---
name: haiz-teach-design
description: Design or build a HAIZ Teach living-textbook lesson or Knowledge Object (read / teach / explore on one shared state), following the HAIZ Plate art direction.
---

# HAIZ Teach · 设计 Skill

用于在 `manyiwant/haiz` 的 `teach/` 目录里新建或修改一节“活的课本”课程，或者一个知识对象（Knowledge Object）。先读 `teach/docs/ART-DIRECTION.md`、`KNOWLEDGE-OBJECT.md` 和 `COURSE-PROTOCOL.md`。本文件只写做决定时要遵守的规则。

## 1. 核心命题
知识是一个**可以操作、观察和改变的对象**。一节课只有一个知识对象。阅读、授课、实验是它的三种使用方式，共用同一个状态和同一块画布。

## 2. 开工前回答四个问题
1. 这节课里，什么东西是**同一个东西的不同看法**？（例如：频闪像 ↔ x–t 图上的点；遗址的经纬度 ↔ 它的年代横条）写出至少两对。
2. 学生**亲手改变什么**、看到什么跟着变？画面上要能直接拖动，不是只靠滑块。
3. 学生最常见的**错误想法**是什么？把它写成“先猜一猜”的选项。
4. 哪些地方**做不到真实**？（比例、时间压缩、模型简化）写进 `simplifications`。

## 3. 美术规则（HAIZ 图版）
- 纸 `#f3f0e7`、墨 `#1d2422`；颜色只表达语义：
  - 墨蓝 x `#2c5f8d`
  - 朱 v `#b8462b`
  - 琉璃绿 a `#2f7a58`
  - 黄铜 t `#9a7230`
  - 石灰青 air `#7d8b93`
- 一种颜色在一节课里只对应一种意思，并写进 `legend`。
- 字体：正文和标注用 HAIZ Serif，界面用系统无衬线，变量用斜体衬线，批注用 HAIZ Hand。改了课程文字，要重新运行 `tools/build-fonts.py`。
- 三维只用于真的需要三维的对象，材质用哑光。表示方式之间的变化要**连续变形同一组几何**，不能交叉淡入两张图。
- 禁止：卡片墙、仪表盘、渐变（尤其是紫蓝）、玻璃拟态、发光、无意义粒子、入场淡入、图标堆砌、宣传语。
- 动效只在状态变化时出现，静止时不跑帧（统一用 `clock.tick` / `spring`）；要支持 `prefers-reduced-motion`。
- 投影：授课框里的画布会带 `data-zoom`，线宽和字号要按逻辑像素写，才能随它放大。

## 4. 教学规则
- 授课步骤一步一句话，`say` 不超过 20 个字。步骤由状态叠加得到，必须可以重放。
- 每节课至少两道 `predict`，投票只能出现在有题目的小节。
- 正文里的数字要么由模型实时计算，要么在 `sources` 里有出处；`textbook.checked` 如实写核对到哪一步。
- 历史和人文内容：分开写“发现了什么”（史料）和“据此认为什么”（解释），并写出证据的限度。
- 实验任务要求学生记录或说明结果，不能只写“随便试试”。

## 5. 实现规则
- 静态 ES 模块，没有构建步骤，没有后端。three.js 在 `teach/vendor/three/`。
- 知识对象导出 `meta`、`defaultState`、`liveMap`、`mount`，可选 `readouts`、`recordRow`、`recordReady`、`plotRecord`。实例提供 `draw`、`resize`、`dispose`，可选 `play`、`pause`、`toggle`、`stepFrame`、`landing`、`scrub`。
- 在 `js/ko/registry.js` 登记对象和课程，在 `sw.js` 的缓存清单里加入新文件，在 `index.html` 目录中加一行。
- 画质分级用 `quality()`。性能不够时降低分辨率或范围，不要把形状换成低多边形。

## 6. 验收（必须亲自运行）
1. `node teach/tools/check-courses.mjs` 通过。
2. `node teach/tools/review.cjs <course-id>`：截取桌面、手机、1920 课堂三端的阅读、授课、实验截图，**逐张亲眼看**，检查标注重叠、裁切、空帧、字体回退和对比度；同时检查控制台错误和帧率。
3. 用鼠标和键盘真实走一遍：拖正文活词、点动作词、授课用方向键翻页、书写、存书签、插入实验、记录数据、恢复初始条件。
4. 发现问题就返工，并把问题、做法和提交写进 `teach/docs/REVIEW.md`。自动检查通过不等于美术验收通过。
