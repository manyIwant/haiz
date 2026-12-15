# 知识对象（Knowledge Object）技术文档

> 一个知识对象是**一组数据和几何**，带有若干种**表示方式**。表示方式之间的切换，是同一组几何在弹簧权重下的连续变形，不是换一张图。

## 1. 同源的含义
| 课程 | 同一个东西 | 表示 A | 表示 B | 变化方式 |
|---|---|---|---|---|
| 自由落体 | 频闪位置 xᵢ(tᵢ) | 竖直的频闪柱 | x–t 图上的点 | `unfold`：每个像沿 t 轴向右移到自己的时刻，柱子同时滑到图的纵轴 |
| | 同一组 xᵢ | 位移差 Δx | 速度条 vᵢ | `bars`：相邻两点之间的线段立起来成为速度条 |
| 单调性 | 同一个 f | 图象上的两点 x₁ < x₂ | 三角形比较图上的一个格子 | `pair`：一对点 ↔ 一个格子，点哪个格子，图上的两点就移到哪里 |
| 地球 | 同一个球体、同一条晨昏线 | 立体照片地球 | 课本光照图（墨线、排线） | `ink`：着色器在照片与墨线之间插值；海岸线来自同一份陆地掩膜 |
| | 同一个地球 | 轨道视图 | 侧视（光照图视角） | `cam` / `side`：相机连续移动，长焦镜头 |
| 细胞膜 | 同一批分子实例 | 立体膜片 | 切面 / 课本示意画法 | `cut` 剖切平面滑入；`schem` 把光照压平成平涂、尾部变细 |
| | 同一个细胞 | 细胞尺度 | 分子尺度 | `zoom`：对数缩放，比例尺随投影实时计算 |
| 历史 | 同一组遗址对象 | 地图上的点（经纬度） | 年代图上的横条（起止年代） | `chrono`：点从地理位置移到时间位置，同时拉伸成自己的延续时间 |

**禁止**：用两张预先绘制的图交叉淡入淡出冒充同源变换。本实验中所有表示切换都由同一份数据实时计算。

## 2. 模块接口
```js
// js/ko/<name>.js
export const meta = { id, title, representations: [...] };
export function defaultState(overrides) → state           // 包括 view: { 表示权重... }
export const liveMap = { key: { get(s), set(v, s) → patch, fmt?(v) } }   // 活词与控件的读写
export function mount(host, store, { skin, interactive, onEvent }) → instance
// 可选
export function recordRow(s, inst) → row                   // 实验记录册的一行
export function recordReady(s) → boolean
export function plotRecord(canvas, rows) → html            // 记录册的图和拟合结论
export function readouts(s, inst) → [[semKey, text, unit]] // 授课讲述栏读数
```
实例（`mount` 的返回值）：
```js
{ canvas, draw(), resize(), dispose(),
  play?(), pause?(), toggle?(), stepFrame?(dir),
  landing?() → t_end,            // 有终点的过程
  scrub?: { get(s) → 0..1, set(f) → patch, label(s) }, // 没有“时间”的对象用它驱动时间轴
  mixing?(), derived?() }
```

## 3. 状态
- `createStore(initial, { persistKey, transient })`：浅合并 `set(patch, source)`，订阅者收到 `(state, changedKeys, source)`。
- 持久化：`localStorage['haiz-teach:<courseId>']`。`playing`、`t`、`ended` 等是瞬时键，不保存。
- 书签：`bookmark(label)` 保存完整状态快照，包括笔迹；`restore(i)` 恢复。
- 视图：`state.view` 是若干 0…1 的权重；运行时用 `applyView(name)` 写入课程定义的组合，对象内部用弹簧（`clock.spring`）追随目标权重。
- 课程里可以写 `'tick'`：运行时把它换成一个新的值，用来再次触发“重新融合”这类一次性动作。

## 4. 时钟与性能
- 全局只有一个 rAF 循环（`clock.tick`），没有活动的 ticker 时停止。
- 画质分级 `quality()`：0 / 1 / 2，依据软件渲染检测、CPU 核数、内存和屏幕宽度，可以用 `?q=` 强制指定。
  - 膜：q 决定膜片大小（半宽 7 / 9 / 11 nm）和球体细分；**分子数量随膜片面积变化，分子形状不降级成低多边形**。
  - 地球：q 决定贴图分辨率（2048 或 1024）、抗锯齿和像素比上限。
- 帧调速器（膜）：连续出现慢帧时降低渲染分辨率（最低 0.5 倍），不减少分子。

## 5. 新建一个知识对象的步骤
1. 先写模型（纯函数、可测试），例如 `freefall-model.js`、`earth-model.js`。
2. 列出它的表示方式，并为每一对表示写出“同一个东西是什么”（上表那一列）。
3. `mount` 里只画一次，所有表示从同一组几何插值得到。
4. 给出 `liveMap`、`readouts` 和可选的 `recordRow`。
5. 在 `registry.js` 中登记。
6. 写课程数据（见 `COURSE-PROTOCOL.md`）。

## 6. 依赖
- three.js r170（MIT），本地放在 `vendor/three/`，只用于地球和膜。
- Natural Earth（公有领域）晕渲地形、陆地与河流，经 `tools/build-geo.py` 生成。
- 字体：Noto Serif SC、霞鹜文楷轻便版（OFL 1.1），由 `tools/build-fonts.py` 子集化。
- 没有构建步骤，没有后端。
