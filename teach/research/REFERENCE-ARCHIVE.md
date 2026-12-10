# HAIZ Teach · Living Textbook 参考作品调研档案

> 调研方式：2026-12-08 用无头 Chromium（Playwright，视口 1440×900，deviceScaleFactor 1，WebGL 走 SwiftShader 软件渲染）逐站打开、滚动、拖动、点击，并在操作前后截图。截图共 60 张，存放在 `shots/`。
> 说明：文中的时间数据都是在软件渲染下实测或按截图间隔估算的，真实 GPU 上会更快。凡是没有核实的技术判断都标了「推测」。DOM 只读了公开的结构（字体、元素数量、脚本文件名），没有往仓库里复制任何源代码或素材。

---

## 一、逐站记录

### 1. Every Joule（iamtechartist.com/every-joule）· 重点参考

**操作**：落地页检测到「浏览器未开启图形加速」，提示 *Open anyway*（01）。点进 `/Apps/every-joule/`，等约 25 秒首帧才出来（02）。之后依次做了这些事：点 3D 场景里的自行车（03）；在左页预测题里勾选 "In the thermal stores around it"（04）；点 *Lift the flap*（05）；点工具条的「观看演示」，在 2s、6s、12s 各截一张（06、07）；点「下一跨页」看翻页（08）；用鼠标拖动场景，相机绕书旋转，露出目录页（09）；打开 *For teachers* 教师页（10）。

**观察**：
- 构图：整个视口是一张 1440×900 的 canvas，画面是一本精装书摊在灰绿桌垫上，书外是木纹桌面和斜射的窗光阴影。左页是印刷体：课题、公式 `Ep = m g h`、关键词、预测题、"WHY? Lift the flap" 卡片、挑战。右页是线稿插图，"lift off the page" 后变成立体墨线模型。底部是浮动的胶囊工具条：目录、上一页、播放、页码标题、下一页、声音、静止模式、教师。
- 字体：书页用 Source Serif 4，正文 15.5px；落地页用 Manrope 18px，行高 1.7，背景 #F7F4EC，铺 120px 网格纸纹。
- 动画节奏：点物体后，墨线模型像在纸上被画出来一样逐段立起，软件渲染下 4.5 秒还没画完。演示中，重力势能罐 2 秒时开始充紫色光，6 秒时一条弧线把能量送往旁边的罐子，12 秒时第二个罐子出现蓝色液面，每个罐子下方都有焦耳读数。翻页是一张真实卷曲的纸，8 秒时仍在翻（受软件渲染拖累）。
- 教学结构：每课一个跨页，固定走「预测 → 观看 → 动手 → 掀翻盖看解释 → 挑战盖章」五步。预测题下面有 "Clear my prediction"；必须先作答，翻盖才有意义。
- 可访问性：DOM 里有一套完整的镜像，包括 "Show the kinetic store … nuclear store" 八个按钮、"Watch the demonstration (Space pauses, Escape stops)"、"Still mode (stop all motion)"，WebGL 场景里每个可交互物都有对应的 DOM 按钮。
- 教师页（10）：用普通 HTML 排版，提供 *Projector mode*、*Print*、*Sources* 按钮；可以按考试局（AQA / OCR A / OCR B / Edexcel / Cambridge / CBSE）筛选课程措辞；十课做成卡片，每张附核心公式。
- 技术：推测是 Vite 打包（单个 `assets/main-*.js`）加 Three.js 一类 WebGL 库，书页文字可能是 canvas 纹理。没有 WebGL 时会显示 "This book needs WebGL" 的 DOM 兜底。

### 2. Bartosz Ciechanowski：Mechanical Watch / Curves and Surfaces

**操作**：在手表文章里，拖动首图的手表改变视角（13），拖动剖视滑块（14）；拖扭簧滑块（15→16）；把发条滑块拖到底并按住（17），松手后 200ms、1s 各截一张（18）。在曲线文章里拖了「螺旋度」滑块（19→20），拖了一个控制点（21），看了「影响范围染红」的那张图（22），又拖动面具让它旋转（23）。

**观察**：
- 版式：单栏 704px，IBM Plex Sans 19.2px，行高 30.72px（1.6），#444 灰字配 #F8F8F8 底。插图居中，宽 300–500px，比正文窄，四周大面积留白。全文约 75,000px 长，手表一文有 93 个 canvas，曲线一文有 89 个。
- 正文里的术语按颜色编码：spring 是黄色，barrel 和 mass 是红色，和图中零件同色。图文之间靠颜色对应，不靠标号。
- 滑块不是 `<input type=range>`，而是自绘的 `.slider_knob` div。颜色跟随所控对象，扭簧用红色，发条用灰色。
- 动画：发条松手后不到 200ms 滑块就基本归位，1 秒内弹簧完全恢复，物理上的「回弹」做得很直接。被修改过的图左下角会出现「复位」按钮（21、23），没改过的图不显示。全文顶部有一个全局暂停开关。
- 教学逻辑：先给一个不好用的控制方式，即螺旋度加大小两个滑块，并说明它画不出 S 形；再引出控制点。用反例为新概念的必要性做铺垫。
- 技术：推测每张图是独立的 WebGL/2D canvas，只渲染进入视口的那几张（`js/base.js` + 文章专属 js）。

### 3. visualrambling.space（打开了 3 篇：Dithering Part 1、Understanding Neural Network、Moving Objects in 3D）

**操作**：首页列表；每篇点击屏幕右半边翻页，在第 3、6、10、16（或 18）步截图，并在点击后 150ms 和 600ms 各补一张。

**观察**：
- 形式是全屏 canvas 加「点右侧前进」的幻灯片式叙事，底部有刻度式进度条。滚动不起作用，叙事完全靠点击推进。
- 每篇用一种饱和底色：Dithering 是黄色，神经网络是蓝色，3D 是紫色。文字是一行行带底色的字幕条，压在图形之上（25、29、31），用 GeistPixel / 等宽字体。
- 镜头：Dithering 从像素级特写拉回到整幅图，150ms 时还在运动，600ms 时到位。神经网络把手写数字转成 3D 像素方块（29）；讲加权和时，四个 "0.8 × 1.5" 标签沿连线汇聚到接收神经元，数值从 0.0 → 1.2 → 1.9 逐步累加（30→31）。3D 那篇里，立方体沿 x 轴移动，坐标标签同步从 3 变成 0（32→33）。
- 教学逻辑：一步只讲一句话，图像变化正好对应这句话。数字直接贴在图形上，而不是放在旁边的公式里。
- 技术：每篇一个 `bundle.js`，canvas 1440×900，`position:absolute`。推测用 Three.js 加补间库。

### 4. The Pudding（打开了 3 篇：Dicing an Onion / Women's Pockets / The Afterlife of Pi）

**操作**：每篇平滑滚动并采 8 帧。Onion 一篇把「刀数」滑块从 10 拖到 3，并打开 Explode 开关（35→40）。Pockets 一篇点了 "iPhone X" 测试能否放进口袋（41→42）。

**观察**：
- Onion：Tiempos Text 22px，深莓色 #4B0C2F 配奶油色 #FFF8EF，正文栏 576px。标题字是洋葱切片照片拼出来的。交互面板粘在顶部，包含 Explode 开关、刀数滑块、实时标准差读数和 "EXCELLENT / GOOD UNIFORMITY" 评级徽章。10 刀时标准差 37.3%（优秀），改成 3 刀并炸开后是 45.3%（良好），碎块按大小着色铺开（40）。
- Pockets：d3 v4 画了 100 个 SVG。80 条牛仔裤的口袋轮廓叠在一起（36），再叠出男女平均口袋（37）。点物品后，iPhone 被放进两种口袋，显示 "40% of women's pockets and 100% of men's"（42）。
- Pi：Times 32px/48px 的超大正文；20 个 canvas；配 Play/Restart/速度单选/步进滑块；数字频次直方图把 "7" 标红（39）。
- 技术：近年作品是 Svelte 的 starter 加 d3（starter 为 MIT，见第三节）。

### 5. Mathigon 课程 + Polypad

**操作**：打开 Probability › Introduction。滚到底部，看到「完成上面的练习才能继续」的门槛（43）；点开填空（44），故意选错答案 "next coin toss"（45）；点 *Reveal all steps*，用两颗骰子求和模拟连掷 1000 次（46→47）。在 Polypad 新建画板，展开 Polygons，把六边形和三角形拖到画布上（49）。

**观察**：
- 渐进揭示：内容分成很多小步，底部提示 "To reveal more content, you have to complete all the activities… Skip to the next step or reveal all steps"。左侧是品红色章节栏，正文 Source Sans Pro 18px/28.8px，人物名字带下划线，点开是浮出的小传。
- 答错时，填空变成红色 ×，右下角狐狸助教 Archie 弹出 "Try again!"，前后约 1 秒。
- 骰子模拟用绿色横线表示理论概率、蓝色柱表示实验频次，1000 次之后柱顶基本贴住绿线。
- Polypad 里选中图块后会出现旋转柄和浮动工具条（Cut / 动画 / 复制 / 删除 / 帮助）。
- 技术：用自定义元素 `x-blank`、`x-var`，一个页面里有 135 个 SVG。Mathigon Studio 已开源（许可见第三节）。

### 6. Distill · Why Momentum Really Works

**操作**：把首图的 β 从 0.99 拖到 0.17，再把起点从左上拖到左下（50→51）。
**观察**：等高线底图用冷灰蓝色，路径用橙色，只有两个滑块，右侧配一段说明。β 很高时路径曲折地振荡着逼近最优点；调低之后，路径先大跳一步，然后缓慢爬行，到演示结束也没到达最优点。正文 Georgia 20px/31px，栏宽 648px。
页脚写明：「Diagrams and text are licensed under Creative Commons Attribution CC-BY 2.0」。

### 7. Seeing Theory（Basic Probability › Chance Events）

**操作**：进入章节，点 *Flip 100 times*（55→56）。
**观察**：站点顶部标注 "This site is archived for reference"。左栏是说明文字和硬币，右侧是「观测」（绿）与「真实概率」（蓝）两组柱。100 次抛掷是一次次播放的，约 13 秒后两组柱高度接近。技术是 d3 + jQuery UI + jStat + MathJax。

### 8. Nicky Case · Parable of the Polygons

**操作**：阅读规则区；在自动模拟里点 *START MOVIN'*（62→63）。
**观察**：整篇由 19 个 iframe 小模拟串成。点开始后约 3 秒内，隔离度从 0% 升到 55%，曲线画在棋盘旁边。手绘风的三角和方块带表情，规则卡写成 "unhappy / happy / meh"。（单独打开 `manual.html` 时棋子没有渲染，嵌在正文里才正常。）

### 9. PhET · Projectile Motion（HTML5）

**操作**：进入 Intro，勾选速度 Components，点发射（52→53，0.7 秒时截图）；把炮管拖到 50°，再次发射（54）。
**观察**：飞行中的物体带着绿色水平和竖直分量箭头。旧轨迹保留在画面上，两条抛物线可以直接比较。场景里有 15.0 m 靶子、身高参照小人、卷尺和时间/射程/高度探针。播放支持 Normal / Slow。控件大，线条粗，背景是高饱和的天蓝和草绿，投影时也看得清。

### 10. GeoGebra Classic

**操作**：在输入栏键入 `f(x)=a*x^2+b`，系统自动生成 a、b 两个滑块；把 a 拖到 −3.9（58→59）。
**观察**：缺失的参数会自动变成 −5…5 的滑块，代数区和图形区实时联动，开口翻转很直观。有一个坑：用物理键盘输入时 `^2+b` 被吞进了指数里，必须按 → 跳出上标。屏幕键盘默认占视口下方约 1/3。

### 11. HHMI BioInteractive · Virus Explorer（部分失败）

资源页能正常打开（64）：注明适用高中和 AP/IB，附学生学习单 PDF 和 Google Folder，简介写着包含 10 种病毒的 3D 模型，可旋转、可看剖面。**互动本体 `media.hhmi.org/.../virus-explorer/` 在本环境没有跑起来**：第一次被 F5 网关拦截，第二次脚本请求返回了 HTML（`Unexpected token '<'`、`webpackJsonp is not defined`），页面只剩无样式的分类链接列表（65）。所以没能观察到 3D 病毒模型和交互，以下不对其效果做任何描述。

### 12. Google Arts & Culture · The Starry Night

**操作**：打开作品页（66），点放大镜进入看图器，滚轮放大 8 次（67）。
**观察**：6 秒左右就加载到笔触级的瓦片，颜料的厚度和刮痕清晰可见。页面底部常驻一个 "Culture Weekly" 订阅浮层，遮住了画作的下沿。

### 13. 长期关注：explorabl.es / ExplainerTools

explorabl.es/all 收录 180 条，用卡片加学科标签组织（60），适合当选题库。ExplainerTools 首页口号是 "Change one thing and see why"，每个原创模型配一段短片，引导「先看问题，再玩答案」（61）。

---

## 二、交互案例（20 个）

**案例 1｜预测—观看—掀盖 三段式**（Every Joule）
截图：shots/04-everyjoule-predict-chosen.jpg、shots/05-everyjoule-lift-flap.jpg
机制：先勾选预测，再点 "Lift the flap"，纸卡翻开露出解释，预测保留在原处，可以和解释对照。
为何有效：先让学生说出自己的直觉，答案才会和直觉产生冲突。
时间与视觉：翻盖约 1–2 秒；解释卡是纸质米色，和书页的白色区分开。
HAIZ 借鉴：每节「活页」的核心图示前都放一道单选预测题，答完才解锁解释。

**案例 2｜能量罐流动**（Every Joule）
截图：shots/06-everyjoule-watch-transfer-6s.jpg、shots/07-everyjoule-watch-transfer-12s.jpg
机制：每种能量储存对应一个固定颜色的罐子，液面高度表示焦耳数，转移时用发光弧线连接两个罐子。
为何有效：把「守恒」这个抽象概念变成看得见的容器和流动，并且全书始终用同一套视觉语言。
时间与视觉：一段演示约 10–15 秒，节奏分为充能、弧线转移、对方罐子上涨三拍。
HAIZ 借鉴：对守恒类概念（能量、质量、电荷）定一套全书统一的容器隐喻和配色。

**案例 3｜教师页：投影模式 + 考纲筛选**（Every Joule）
截图：shots/10-everyjoule-teachers-notes.jpg
机制：教师内容和学生内容分开排版；可按考试局只显示对应措辞；提供投影和打印入口。
为何有效：降低备课负担，同一套内容可以对接不同课程标准。
HAIZ 借鉴：做「教师视图」，按人教版、沪教版等教材版本和课标条目筛选，并提供一键投影版式。

**案例 4｜点物亮罐 + DOM 镜像按钮**（Every Joule）
截图：shots/03-everyjoule-tap-bike-after-1500ms.jpg、shots/02-everyjoule-lesson1-spread.jpg
机制：在 3D 场景里点物体会点亮对应的储存罐；DOM 里另有一套等价按钮，以及静止模式和键盘操作。
为何有效：不能用鼠标或不能看动画的学生也能完成同样的任务。
HAIZ 借鉴：所有 canvas 或 WebGL 交互都要有一个 DOM 等价控件；提供「静止模式」，方便投影和照顾晕动症学生。

**案例 5｜剖视滑块**（Ciechanowski 手表）
截图：shots/13-ciechanowski-watch-fig1-before.jpg、shots/14-ciechanowski-watch-explode-slider-after.jpg
机制：一个滑块把机芯沿轴向一层层拉开，可以同时拖动旋转视角。
为何有效：「整体」和「部件」之间可以连续过渡，不会在两张静态图之间跳着看。
HAIZ 借鉴：细胞、发动机、校园建筑等对象都可以用「爆炸滑块」，0 表示完整，1 表示完全拆开。

**案例 6｜松手回弹**（Ciechanowski 发条）
截图：shots/17-ciechanowski-mainspring-held.jpg、shots/18-ciechanowski-mainspring-released-1s.jpg
机制：滑块按住时把发条卷紧，一松手不到 200ms 就弹回原位。
为何有效：手上的「张力感」对应弹性势能，学生用身体感受到了概念。
HAIZ 借鉴：弹簧、弹性势能、单摆等内容可以用「按住施力、松手释放」的交互，代替单纯的数值滑块。

**案例 7｜影响范围染红**（Ciechanowski 曲线）
截图：shots/21-ciechanowski-curves-drag-controlpoint.jpg、shots/22-ciechanowski-curves-influence-red.jpg
机制：选中一个控制点后，曲线按受它影响的程度染成红色，不受影响的段是灰色。
为何有效：「局部性」这种看不见的性质被直接画了出来。
HAIZ 借鉴：讲函数参数、权重、电路支路时，可以用「受影响程度着色」来表达依赖关系。

**案例 8｜先给坏方案**（Ciechanowski 螺旋滑块）
截图：shots/19-ciechanowski-curves-spiral-slider-before.jpg、shots/20-ciechanowski-curves-spiral-slider-after.jpg
机制：先让读者玩一个怎么也画不出 S 形的参数系统，再引出控制点。
为何有效：学生自己体会到旧工具不够用，就会主动需要新概念。
HAIZ 借鉴：引入坐标系、向量、化学式等新工具之前，先让学生用「笨办法」试一次。

**案例 9｜数字贴着图形流动**（visualrambling 神经网络）
截图：shots/30-visualrambling-nn-weighted-sum-150ms.jpg、shots/31-visualrambling-nn-weighted-sum-settled.jpg
机制：乘积标签沿连线飞向神经元，累加值逐步跳动更新。
为何有效：公式里每一项是从哪里来的，有一条清楚的空间轨迹。
时间与视觉：单步过渡约 0.5 秒；字幕条是深色底配白字，和图形分层。
HAIZ 借鉴：讲求和、加权平均、化学计量这类运算时，让数字沿图中路径移动，不要只放一个静态公式。

**案例 10｜镜头从像素拉到全图**（visualrambling Dithering）
截图：shots/25-visualrambling-dithering-cover.jpg、shots/27-visualrambling-dithering-zoomout-settled.jpg、shots/28-visualrambling-dithering-threshold.jpg
机制：每点一次，镜头在不同尺度之间移动，先看清单个像素的规律，再看整体效果。
为何有效：同一个对象，换一个尺度，就换了一种理解。
HAIZ 借鉴：从地图到教室、从细胞到分子，可以设计「点一下推进一个尺度」的叙事。

**案例 11｜粘性面板 + 实时指标徽章**（Pudding 洋葱）
截图：shots/35-pudding-onions-slider-before.jpg、shots/40-pudding-onions-slider-explode-after.jpg
机制：顶部面板滚动时保持可见，滑块变化后实时更新标准差和「优秀 / 良好」评级。
为何有效：学生的操作立刻得到一个量化评价，「优化」这件事变得可以玩。
HAIZ 借鉴：实验类内容加一个实时「误差」或「得分」读数，并配一句人话评级。

**案例 12｜「能放进去吗」实物测试**（Pudding 口袋）
截图：shots/41-pudding-pockets-fit-before.jpg、shots/42-pudding-pockets-fit-iphone-after.jpg
机制：点选生活物品，把它放进两种口袋，直接显示百分比。
为何有效：抽象的尺寸差异变成了「我的手机放不进去」这样的切身感受。
HAIZ 借鉴：讲比例、体积、单位换算时，用学生熟悉的物件（课本、饭卡、篮球场）做尺度参照。

**案例 13｜门槛式填空 + 助教反馈**（Mathigon）
截图：shots/43-mathigon-gated-blank-before.jpg、shots/44-mathigon-blank-choices-open.jpg、shots/45-mathigon-wrong-answer-tryagain.jpg
机制：句子中嵌入选择填空，答对才会揭示下一段；答错显示红色 ×，助教说 "Try again!"。同时提供「跳过 / 全部展开」作为退路。
为何有效：把阅读变成一段对话，又不会把学生卡死。
HAIZ 借鉴：课堂上只保留「全部展开」，方便教师投影；自学模式再启用门槛。

**案例 14｜理论线 vs 实验柱**（Mathigon 骰子 / Seeing Theory 硬币）
截图：shots/46-mathigon-dice-sim-before.jpg、shots/47-mathigon-dice-sim-1000rolls.jpg、shots/55-seeingtheory-coin-before.jpg、shots/56-seeingtheory-coin-after-100-flips.jpg
机制：理论概率固定画出来，实验频次随次数增加逐渐逼近它。
为何有效：大数定律的「逼近」过程被看见了。
HAIZ 借鉴：概率统计章节的标配图元，「理论 = 线，实验 = 柱」，配色全书统一。

**案例 15｜首图即实验**（Distill 动量）
截图：shots/50-distill-momentum-hero-before.jpg、shots/51-distill-momentum-beta-lowered-start-moved.jpg
机制：标题下第一张图就能操作：两个参数滑块，起点也可以拖动。
为何有效：读者还没读正文就已经产生了问题（"为什么 β 低了反而到不了"）。
HAIZ 借鉴：每章的封面图做成一个最小可玩模型，参数不超过 2 个。

**案例 16｜轨迹保留 + 分量箭头**（PhET 抛体）
截图：shots/52-phet-projectile-intro-before.jpg、shots/53-phet-projectile-midflight-components.jpg、shots/54-phet-projectile-two-angles-compare.jpg
机制：每次发射的轨迹都留在画面上；勾选后显示速度的水平和竖直分量。
为何有效：可以做「控制变量」的对比实验，分量分解随运动同步显示。
HAIZ 借鉴：物理实验页默认保留最近 3 次结果，用于对比，并配一个「清除」按钮。

**案例 17｜个体规则 → 群体结果**（Nicky Case 多边形）
截图：shots/62-ncase-polygons-auto-before.jpg、shots/63-ncase-polygons-auto-after-12s.jpg
机制：每个个体只有一条温和的偏好规则，运行后约 3 秒，隔离度升到 55%，曲线同步画出。
为何有效：让学生看到「涌现」，这种反直觉的结论很难被遗忘。
HAIZ 借鉴：适用于生态、人口、扩散、政治与社会等章节，用元胞模拟加同步曲线。

**案例 18｜输入式生成滑块**（GeoGebra）
截图：shots/58-geogebra-sliders-auto-created.jpg、shots/59-geogebra-drag-slider-a-negative.jpg
机制：输入带参数的式子，系统自动生成滑块，代数和图形同步变化。
为何有效：学生自己写下的式子马上就能拿来实验。
HAIZ 借鉴：数学页直接嵌入 GeoGebra 小程序（注意许可证），或者自己实现一个「式子 → 滑块」的轻量版本。

**案例 19｜深度缩放看笔触**（Google Arts & Culture）
截图：shots/66-artsculture-starry-night-asset.jpg、shots/67-artsculture-deepzoom-brushstrokes.jpg
机制：瓦片金字塔式的深度缩放。
为何有效：可以「走近」到肉眼在展厅里都看不到的细节。
HAIZ 借鉴：美术、地理、历史文物页用 IIIF 或 Deep Zoom 瓦片，但不要加任何遮挡画面的浮层。

**案例 20｜坐标标签随物体补间**（visualrambling 3D）
截图：shots/32-visualrambling-3d-xaxis-150ms.jpg、shots/33-visualrambling-3d-xaxis-settled.jpg
机制：立方体沿 x 轴移动时，挂在它身上的数值标签同步滚动。
为何有效：「坐标」和「位置」是同一件事，学生看到的是同一个东西在动。
HAIZ 借鉴：讲坐标、向量、位移时，数值标签要跟着对象走，不要放在固定的角落里。

---

## 三、四类归纳

### （1）值得借鉴的设计思想
- **书的隐喻加跨页结构**（Every Joule）：左页放文字和公式，右页放活图示，一个跨页讲一个概念，这和中国教材「一课一页」的习惯天然吻合。
- **预测先于解释**（Every Joule、ExplainerTools 的「先看问题再玩答案」）。
- **颜色即索引**（Ciechanowski 术语着色、Every Joule 八色能量罐）：图例不另外放，正文本身就是图例。
- **一步一句**（visualrambling）：每次推进只引入一个新元素。
- **反例先行**（Ciechanowski 螺旋滑块）。
- **结果可量化**（Pudding 标准差徽章、PhET 靶子）。
- **退路设计**（Mathigon「跳过 / 全部展开」、Every Joule「静止模式」）。
- **教师层**（Every Joule 教师页、BioInteractive 学习单）：同一内容面向两种读者。

### （2）值得学习的技术实现
- 只渲染进入视口的 canvas（Ciechanowski 一页约 90 个 canvas 仍然流畅，推测用了 IntersectionObserver 加按需重绘）。
- WebGL 场景配 DOM 镜像控件，再加 WebGL 不可用时的兜底页（Every Joule 已验证存在 "This book needs WebGL" 兜底和完整的按钮镜像）。
- 自绘滑块（`.slider_knob`），颜色与所控对象绑定；修改后出现「复位」按钮。
- 粘性交互面板（`position: sticky`）配合滚动步骤（Pudding）。
- 自定义元素做行内交互（Mathigon 的 `x-blank`、`x-var`），文本和组件混排。
- 「式子 → 滑块」自动参数化（GeoGebra）。
- 深度缩放瓦片（Arts & Culture，推测是自家格式；开源替代是 OpenSeadragon 加 IIIF）。
- 一个 iframe 一个小模拟（Nicky Case），隔离性好，但会增加加载开销。

### （3）可合法复用的开源资源（已核实的写明来源，未核实的单独标注）
| 资源 | 许可 | 核实情况 |
|---|---|---|
| PhET HTML5 模拟 | **CC BY-NC 4.0**（非商业，需署名） | 已核实 phet.colorado.edu/en/licensing。注意：任务说明里的「GPL/CC-BY」已过时；源码现迁入单仓库，源码许可**未核实** |
| Seeing Theory 仓库 | Apache-2.0 | 已核实 raw LICENSE |
| Distill 文章模板 distillpub/template | Apache-2.0 | 已核实 raw LICENSE |
| Distill「Momentum」图与文 | CC-BY 2.0（文章页脚声明；仓库 LICENSE 为 Creative Commons 文本） | 已核实 |
| Mathigon Studio | 代码 MIT；图像、媒体、UI 为 CC BY-SA 4.0；字体 OFL；不授予 "Mathigon" 商标 | 已核实 LICENSE.md |
| Mathigon fermat.js | MIT | 已核实 |
| Mathigon textbooks（课程内容） | README 只提到 CLA，**未找到明确许可，视为不可复用** | 未核实 |
| Parable of the Polygons | CC0 公共领域 | 已核实 README |
| Evolution of Trust（ncase/trust） | CC0 1.0 | 已核实 LICENSE |
| The Pudding svelte-starter | MIT | 已核实；具体故事的数据和插图**未逐一核实** |
| GeoGebra 应用与素材 | 非商业免费，商业使用需另行授权 | 已核实 geogebra.org/license |
| NASA 影像（含 Blue Marble） | NASA 媒体「一般不受美国版权保护」，但 NASA 徽标和第三方素材除外 | 已核实 NASA 品牌中心表述；Visible Earth 具体页面在本环境**未能读出文字** |
| Every Joule | © 2026 Techartist，未见开源声明 | 不可复用素材，只能借鉴思路 |
| Ciechanowski 文章 | 未见许可声明（about 页没有读到正文） | 视为保留所有权利 |
| BioInteractive | 只看到 Terms of Use 链接，未读到具体条款 | 未核实，可作为外链使用 |

### （4）不适合 HAIZ Teach 的设计及原因
- **全屏 WebGL 写实场景作为唯一入口**（Every Joule）：在软件渲染下首帧约 25 秒、翻页超过 8 秒。学校机房的老电脑和一体机多数靠核显，课堂上无法承受。必须有轻量 2D 版本。
- **点击右半屏翻页、不能滚动**（visualrambling）：投影时老师站在讲台边，手势很难被学生理解；也不能像课本那样快速跳回上一步。可以借鉴它的节奏，但不照搬交互方式。
- **门槛式强制答题**（Mathigon 默认模式）：45 分钟一节课里，老师不可能等全班每人都答对。课堂模式应默认全部展开。
- **75,000px 超长单页**（Ciechanowski）：按课时切分，教师不好定位。中文正文也不宜照搬 19px 加 704px 的西文栏宽参数（见第四节第 7 条）。
- **超大号 Times 正文、等宽字幕条**（Pudding Pi、visualrambling）：这些风格依赖拉丁字母，中文用宋体或黑体时，32px 正文会让一屏只剩几行，投影时也不够精炼。
- **常驻营销浮层**（Arts & Culture 的 Culture Weekly）：遮挡内容，投影时尤其糟糕。
- **细线、浅灰配色**（Ciechanowski #444 灰字、Distill 浅灰等高线）：投影仪对比度低，浅灰线条会完全消失。
- **屏幕键盘占 1/3 视口**（GeoGebra 默认）：投影时会挤掉图形区，应默认关闭。
- **依赖第三方域名的互动**（BioInteractive 互动在本环境被网关拦截，脚本加载失败）：学校网络有过滤，必须能本地化部署，或者提供离线兜底。

---

## 四、对 HAIZ Teach 的十条结论

1. **一个跨页一个概念**：左栏放文字、公式和关键词，右栏放唯一的主交互图示。投影时右栏可以一键全屏。
2. **预测先行**：每个主图示前放 1 道单选预测；解释用「翻盖」揭示，预测保留在原处供对照。课堂模式下由教师统一揭示。
3. **颜色就是图例**：每章最多 6 种语义色，正文术语和图中对象同色；全书守恒量（能量、物质的量、电荷）使用固定色板。
4. **参数不超过 2 个**：封面图和主图示最多 2 个滑块，或 1 个滑块加 1 个可拖点；需要更多参数的内容进入「实验室」子页。
5. **操作必有可读反馈**：每次拖动或点击，都要在 300ms 内给出数值读数或一句人话评价（参照 Pudding 徽章、PhET 靶子）。对比类实验默认保留最近 3 次结果。
6. **动画短而可停**：单步过渡 400–600ms（参照 visualrambling 实测 600ms 内到位），演示序列不超过 15 秒；提供全局「静止模式」和空格暂停。
7. **为投影和中文排版定参数**：正文思源宋体或黑体，投影版不小于 24px，线宽不小于 2px，对比度不低于 7:1；中文栏宽按每行 28–36 个汉字设置，不照搬西文的 700px 栏宽。
8. **2D 优先，3D 可选**：默认用 SVG/Canvas 2D；WebGL 只作为增强层，并检测性能自动降级。在核显老机上首屏应在 3 秒内可交互，不可交互时显示静态图兜底。
9. **每个 canvas 都有 DOM 镜像**：可交互对象对应可聚焦的按钮或列表，可以用键盘操作；canvas 只在进入视口时渲染，离开时暂停。
10. **教师层与素材许可清单**：每节附教师视图（课标条目、投影版、打印版、学习单）。外部资源只用已核实许可的（CC0、MIT、Apache、CC BY；CC BY-NC 和 GeoGebra 只在非商业前提下使用），在页脚逐项署名；未核实的资源一律只外链，不内嵌。
