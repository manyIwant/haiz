# FIXES-R2 · 第一轮独立评审后的四项修正

分支 `fixes-r2`（基于 `experiment/teach-living-textbook` 的 a444bd1）。只改动 `teach/`；没有改 `js/core/lesson.js`，也没有改 `js/ko/freefall-model.js` 的任何数字。

## 1. 数学 · 单调性的判定不再来自取样网格

**问题。** `analyse()` 在区间上取 90 个点、比较所有点对，就给出“单调递增 / 单调递减 / 不单调”。有限个点的比较不是证明：一段比网格间距还短的下降会被漏掉。`tools/verify-monotonic.mjs` 找到了两个实例——对 f(x) = (x − 1)² − 1 在 [0.995, 3] 上、对 x − 0.9 sin 2x 在 [0.4889, 2.6] 上，旧网格都会写“单调递增”，而函数在这两个区间上都不单调。

**修正。**

- 新模块 `js/ko/monotonic-exact.js`，导出 `judge(s)`。对 FUNCS 中每一类函数按表达式推理，不取样：
  - 二次函数 a(x − h)² + k：比较顶点 h 与区间端点，并看 a 的正负；端点恰好等于 h 时，仍按闭区间严格单调处理（如 [1, 3.5] 上严格递增）；a = 0 视为常函数。
  - 一次函数 kx + 1：k > 0 严格递增，k < 0 严格递减，k = 0 为常函数。
  - 1/x：区间含 0（包括端点为 0）时判为“区间含无定义点”，并说明它在 [lo, 0) 和 (0, hi] 上各自严格递减、但合起来不递减（f(−1) = −1 < f(1) = 1）。
  - x³/4：处处严格递增；区间含 0 时特别说明导数为 0 不影响严格性（x₂³ − x₁³ = (x₂ − x₁)(x₁² + x₁x₂ + x₂²) > 0）。
  - |x − 1|：看折点 1 是否在区间内部；端点恰为 1 时严格单调。
  - x − 0.9 sin 2x（选学）：f′(x) = 1 − 1.8 cos 2x，零点为精确的 ±½ arccos(1/1.8) + kπ（β ≈ 0.490883）；按区间内部的零点切分，每段由 f′ 的符号定方向。
- 返回 `{ verdict, strict, pieces, reason }`。verdict 取 `严格递增 | 严格递减 | 常函数 | 不单调 | 区间含无定义点`；strict 只在严格递增或严格递减时为 true；pieces 是区间内的最大严格单调段（1/x 的段用 `open` 标出不含的端点）；reason 是一句可以直接朗读的中文。常函数的说法是：它同时是非严格递增（不减）和非严格递减（不增），但不是严格单调，不算教材意义下的单调递增或递减。
- 界面：数对图的颜色仍来自取样，但图上明确写出“数对图：取样示意，不是证明”；下面一行的“按表达式判定：……”和画布的 aria-label 都改由 `judge()` 给出（aria-label 读出整句理由）。`analyse()` 不再返回 verdict，只保留取样计数。
- 顺带改正：FUNCS 中 wave 的标签原写作“x − sin 2x”，与实际函数 x − 0.9 sin 2x 不符，已改正；k = 0 时公式显示为 f(x) = 1，不再是“0x + 1”。
- 课程文字（`courses/monotonic.js`）：“任意长什么样”一节说明颜色是取样示意、判定来自表达式推理；教师口播从“全是绿色：在 [1, 3.5] 上单调递增”改为“取样全是绿色；顶点 x = 1 是区间左端，所以在 [1, 3.5] 上单调递增”；“简化说明”补充判定方法，并指出网格可能漏掉过短的下降段。课程中不再有把网格当作证明的说法。

截图：`docs/shots/fixes-r2/mono-quad-0.9-3.5.jpg`（取样只在角上有一点红，判定为不单调）、`mono-inv-hole.jpg`（区间含无定义点 0）、`mono-lin-k0.jpg`（常函数，不是严格单调）。

## 2. 物理 · 刻度尺与坐标轴分开

**问题。** 自由落体画面上，厘米刻度尺和以米为单位的 x 轴叠在同一条竖线上（unfold 时尤其明显：左边读数 0–180 cm，轴名却写 x / m），学生容易读错单位。

**修正（只改 `js/ko/freefall.js` 的绘制，不改模型数字）。**

- 刻度尺画成一个实物：有尺面、边框和圆角，单位“cm”印在尺面顶端；读数始终用厘米（h = 15 m 时读到 1500）；零点在释放点；尺面宽度按最长读数自动加宽。尺子不会翻转（真实的尺子不能翻转），“换向”时淡出。
- 坐标轴是另一件东西：x–t 图的位移轴有自己的刻度和读数，单位是米（0.5、1.0、1.5 …），轴名“x / m”；unfold 时坐标原点向右让出 34 px，刻度尺留在左边缘（变淡但仍是尺子），两套单位从不出现在同一条线上。
- 截图检查：桌面 1440×900 下逐个看了 space、strobe、unfold（包括变形中途）、flip、bars、fit、tube、drag（h = 1.8 m，另有 h = 15 m 的 space、unfold、drag）；手机 390×844 看了 space、strobe、unfold、flip、tube（h = 1.8 m 与 15 m）；教室 1920×1080 看了 space、unfold。截图：`docs/shots/fixes-r2/ff-*.jpg`（`ff-unfold-before.jpg` 为修正前）。
- 已知遗留（修正前就有）：手机宽度下 h = 15 m 时 t 轴读数较挤；变形中途地面的斜线会短暂压在“x / m”上。

## 3. 离线 · 实测缓存大小，“已可离线”反映真实缓存

**修正。**

- `sw.js` 升到 `haiz-teach-v2`，预缓存改为分步：安装时只缓存外壳（页面、样式、字体、运行时、全部课程文本）；页面打开后立即缓存本课的专属文件；页面空闲后再缓存其余课程（three.js、地球贴图、地图等较大的文件）。每缓存完一项，worker 向所有窗口发送 `{ type: 'haiz-precache-progress', phase, url, done, total }`；收到 `haiz-manifest` 消息时回复完整的条目清单。清单补上了 `js/ko/monotonic-exact.js` 和 `js/core/offline.js`。
- 新模块 `js/core/offline.js`，导出 `watchOffline(el, options?)`：注册 sw.js（可重复调用），向 worker 取得清单，逐项用 `caches.match(url, { cacheName })` 检查 Cache Storage。只有全部条目都在时才显示“已可离线”；缓存过程中显示“正在缓存 n/m”；断网时，如果本课条目齐全显示“离线 · 课程可继续”，否则显示“离线 · 本课未缓存完”。
- 尚未接入 `lesson.js`（该文件正在别处重构）。接入方法：把 lesson.js 中 OFFLINE 一节（`showNet` 以及 `navigator.serviceWorker.register` 那几行）换成

```js
import { watchOffline } from './offline.js';
watchOffline($('#net'));            // 课程 id 默认从 ?c= 读取；也可传 { course: course.id }
```

  API：`watchOffline(el, { course = ?c=, swUrl = 'sw.js', idleTimeout = 8000 })` 返回 `{ state(), refresh(), dispose() }`；`state()` 为 `{ status, done, total, courseDone, courseTotal }`。el 会带上 `data-state = ready | caching | offline | offline-partial | online`，断网时加 class `off`（与现有样式一致）。

**实测数字**（`node tools/measure-cache.mjs --sw <修复前的 sw.js>`；字节为未压缩的文件大小，括号内为 gzip 后的参考值；本地 http 服务器，Chromium，1440×900）：

| | 修正前 v1 | 修正后 v2 |
|---|---|---|
| 首次打开 free-fall，页面自己请求（禁用 SW） | 1046.6 KB，17 个请求 | 同左（页面请求不受 SW 影响） |
| SW 安装后立即在后台下载 | 2518.5 KB（全部 33 项） | 1066.8 KB（外壳 21 项） |
| 打开 free-fall 时立即缓存（外壳 + 本课） | — | 1117.4 KB |
| 空闲后再缓存其余课程 | — | 1413.8 KB |
| 全部预缓存条目 | 2518.5 KB | 2531.2 KB（多了 offline.js 和 monotonic-exact.js） |

字体（三个 woff2，共 907 KB）占首次打开 free-fall 的 87%。“页面请求了但不在 v1 清单里：js/ko/monotonic-exact.js”是因为测量用的是本次修改后的页面：如果沿用 v1 清单，单调性一课断网后会打不开。

工具完整输出：

```
## 1. 首次打开 lesson.html?c=free-fall（Chromium，禁用 service worker，页面自己请求的全部文件）
1046.6 KB（gzip 955.4 KB），17 个请求
  lesson.html                          0.8 KB
  css/teach.css                        3.8 KB
  css/lesson.css                       16.5 KB
  js/core/lesson.js                    29.7 KB
  fonts/fonts.css                      0.5 KB
  js/core/store.js                     2.8 KB
  js/core/live.js                      3.4 KB
  js/core/ink.js                       4.1 KB
  js/core/clock.js                     2.2 KB
  js/ko/registry.js                    0.6 KB
  courses/free-fall.js                 17.8 KB
  js/ko/freefall.js                    46.2 KB
  js/ko/freefall-model.js              4.3 KB
  js/core/plate.js                     6.6 KB
  fonts/haiz-serif-700.woff2           332.1 KB
  fonts/haiz-hand-400.woff2            251.5 KB
  fonts/haiz-serif-400.woff2           323.5 KB

## 2. 每门课首次打开时页面自己请求的字节
  free-fall      1046.6 KB（gzip 955.4 KB），17 个文件
  monotonic      1023.0 KB（gzip 947.9 KB），17 个文件
  earth-motion   1818.6 KB（gzip 1242.2 KB），20 个文件
  cell-membrane  1696.1 KB（gzip 1116.3 KB），17 个文件
  early-china    1204.0 KB（gzip 1111.7 KB），18 个文件
  五门课合计（去重）  2200.2 KB（gzip 1476.6 KB），32 个文件

## 3a. 预缓存清单 · sw.js@a444bd1（修复前） · haiz-teach-v1
  安装时立即缓存（SHELL）            2518.5 KB（gzip 1793.0 KB），33 个文件
  全部预缓存条目合计                  2518.5 KB（gzip 1793.0 KB），33 个文件
  页面请求了但不在预缓存清单里：js/ko/monotonic-exact.js
  在清单里但本次五门课都没有请求：index.html，assets/geo/earth-2048.jpg

## 3b. 预缓存清单 · sw.js · haiz-teach-v2
  安装时立即缓存（SHELL）            1066.8 KB（gzip 967.1 KB），21 个文件
  打开 free-fall      立即缓存   1117.4 KB（gzip 983.1 KB），23 个文件；其中本课专属 50.6 KB（gzip 16.0 KB），2 个文件
  打开 monotonic      立即缓存   1095.5 KB（gzip 977.3 KB），23 个文件；其中本课专属 28.7 KB（gzip 10.2 KB），2 个文件
  打开 earth-motion   立即缓存   2211.9 KB（gzip 1588.0 KB），27 个文件；其中本课专属 1145.0 KB（gzip 620.9 KB），6 个文件
  打开 cell-membrane  立即缓存   1770.6 KB（gzip 1145.4 KB），23 个文件；其中本课专属 703.8 KB（gzip 178.3 KB），2 个文件
  打开 early-china    立即缓存   1278.6 KB（gzip 1140.6 KB），24 个文件；其中本课专属 211.8 KB（gzip 173.5 KB），3 个文件
  空闲后再缓存其余课程（以 free-fall 为当前课）  1413.8 KB（gzip 814.8 KB），12 个文件
  全部预缓存条目合计                  2531.2 KB（gzip 1797.9 KB），35 个文件
  页面请求了但不在预缓存清单里：无
  在清单里但本次五门课都没有请求：index.html，js/core/offline.js，assets/geo/earth-2048.jpg

## 4. 真实 service worker：watchOffline() 的显示与 Cache Storage 实际字节
  本课缓存完成：0.8 s 时 Cache Storage 有 24 项，1126.8 KB（haiz-teach-v2）
  显示“已可离线”：1.4 s 时 Cache Storage 有 36 项，2540.6 KB；state = {"status":"ready","done":36,"total":36,"courseDone":24,"courseTotal":24}
  标签变化（页面时间 ms → 文本）：274 在线 · 453 正在缓存 22/36 · 753 正在缓存 24/36 · 1193 正在缓存 25/36 · 1213 正在缓存 26/36 · 1233 正在缓存 27/36 · 1253 正在缓存 28/36 · 1273 正在缓存 29/36 · 1294 正在缓存 30/36 · 1333 正在缓存 31/36 · 1353 正在缓存 32/36 · 1373 正在缓存 33/36 · 1393 正在缓存 34/36 · 1413 正在缓存 35/36 · 1433 已可离线
  断网后打开 free-fall：课程正常打开；标签：离线 · 课程可继续
  断网后打开 monotonic：课程正常打开；标签：离线 · 课程可继续
  断网后打开 earth-motion：课程正常打开；标签：离线 · 课程可继续

```

真实 service worker 一节说明：页面加载后先显示“在线”（还没拿到清单），随后从“正在缓存 22/36”一路到“已可离线”，此时 Cache Storage 里确实有 36 项、2540.6 KB；断网后重新打开 free-fall、monotonic、earth-motion 三课都能正常打开。36 项比 35 个文件多 1，是因为 `./` 和 `index.html` 是两个 URL。

## 4. 测试与真实输出

`node tools/check-courses.mjs`

```
✓ cell-membrane: 7 nodes, 17 teach steps, 3 predictions, 5 simplifications, 4 sources
✓ early-china: 7 nodes, 17 teach steps, 3 predictions, 5 simplifications, 6 sources
✓ earth-motion: 6 nodes, 14 teach steps, 2 predictions, 5 simplifications, 3 sources
✓ free-fall: 8 nodes, 20 teach steps, 2 predictions, 4 simplifications, 5 sources
✓ monotonic: 7 nodes, 16 teach steps, 2 predictions, 4 simplifications, 2 sources
exit=0
```

`node tools/verify-monotonic.mjs`

```
fixed cases: 32
wave critical points in [−10, 10]: 14, β = 0.490882678289
random intervals: 2943 (严格递减 872，不单调 840，严格递增 959，区间含无定义点 263，常函数 9)
grid vs exact on quad [0.995, 3]: 90-point grid says 单调递增; judge() says 不单调（[0.9950, 1.0000] down · [1.0000, 3.0000] up）
grid vs exact on wave [0.4889, 2.6]: 90-point grid says 单调递增; judge() says 不单调（[0.4889, 0.4909] down · [0.4909, 2.6000] up）
all 2991 checks passed
exit=0
```

`node tools/verify-models.mjs`（只列末尾几行；退出码 0，模型数字与修正前一致）

```
day 205 7 月 25 日 dec 19.693
Haikou daylen summer 13.21 winter 10.79 Beijing summer 14.83 eq 12.00
noon alt Haikou summer 86.6 winter 46.5
exit=0
```

浏览器截图用 Playwright（`chromium.launch()`，脚本内用 Node http 模块起本地服务器，随机端口），见 `docs/shots/fixes-r2/`。
