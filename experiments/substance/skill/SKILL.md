---
name: haiz-substance-design
description: Use when designing or changing a HAIZ App page (native/web) for information density, material, motion or performance. Gives the rules, the measurements to run and the primitives to reuse.
---

# HAIZ Substance · 设计与实现规则

HAIZ App 的页面印在纸上：内容是纸，信和照片是物，玻璃只给导航。下面每条都有测量或代码可依。

## 1. 信息密度：先问学生打开时要知道什么

1. 列出这一页的问题（今日：现在几点 / 下一件事 / 接下来的课 / 今天要做的 / 要注意的）。
2. 在 390×844 和 360×800 上，按一天中的四个时刻（07:20、10:20、15:30、19:10，`?now=` 固定时间）量**首屏（底栏以上）能回答几个问题**：`node /tmp/density.mjs`，脚本写法见 `experiments/substance/README.md`。
3. 背景信息（课）压缩成**节律**：一格一节，只有名字是粗的；过完的半天收成一行。前景信息（要做的）用整行。
4. 领袖不吞屏：大数字放在名字旁边，不另起一行。
5. 小兵不消失：时间、地点、来源、把握程度降字号和颜色，不删。
6. 空的一步写缺什么，不隐藏（学习页「拍一张笔记」）。
7. 禁止：靠缩小字号提高密度；一张大卡片只放一句话；为了统一让不同功能用同一种版式。

## 2. 确定性四通道（沿用，不要另造）

字重（确认了吗）· 来源印 师/群/转/我（谁说的）· 虚线 + ?（机器有把握吗）· 雾（时间定了吗）。重要的不确定再加一句话说明。组件在 `afterword/certainty.tsx`。

## 3. 材质

- 玻璃只给浮在内容上的导航层（底栏、侧栏、抽屉）。内容层不用玻璃。
- 栏下有滚动内容时，用**滚动边缘渐隐**，不要用 `backdrop-filter`（顶栏实测 −35% 合成成本）。
- 新的玻璃表面必须读 `data-tier`：`low` 时不读背后像素，保持颜色、边线、阴影。`ui/tier.ts`。
- 想加玻璃之前，先用 `native/perf/gpu-ab.mjs <url> <route> scroll baseline,<你的变体>` 量一次。

## 4. 动效

- 弹簧用 `springOf(阻尼, 响应)`，不用时长。点按 100% 阻尼；只有甩向目标时才允许回弹（`releaseDamping`）。
- 松手时按投影选目标：`pickStop(stops, x, v)`；把手指速度交给弹簧（`spring.v = v`）。
- 越界用 `band()` 橡皮筋。
- 按下即停：动画途中被抓住时，从当前位置继续，不跳。
- 只写 transform、opacity、clip-path 或一个 CSS 变量；每帧不重渲染 React；都挂在 `kernel/motion` 的同一个时钟上。
- 往返对称：从哪里出来，回到哪里。
- 每个动效都要有减少动态效果时的版本。

## 5. 性能

- 先量再改。SwiftShader 下帧率区分不出差异，看合成线程的 ms/s。
- 真机瓶颈已知在 WebView RenderThread（合成与光栅），不在 JS。不要为提帧率删动画，先找每帧在重算的那块像素。
- 静止时不渲染：用 `kernel/motion` 的时钟，它在没东西动时睡眠。

## 6. 海中智能进入学习页

只通过 `learning/contract.ts` 的 `accept()`。推测的内容必须有原文依据；只有学生能确认；课件只能调用 App 自带模拟器。

## 7. 不要碰

正式版生产入口、`release.json`、液态底栏 / 侧栏 / 页面转场的实现、信箱仪式的步骤（可以加跳过，不能删步骤）。
