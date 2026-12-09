// HAIZ Teach course descriptor · schema haiz-teach-course/1 (see docs/COURSE-PROTOCOL.md)
import { landingTime, BODIES } from '../js/ko/freefall-model.js';
// Plain data: everything here could be JSON except the HTML strings' inline markup.
// Markup available in `read` paragraphs:
//   <span class="live" data-key data-min data-max data-step data-digits>  draggable value
//   <span class="live pick" data-key data-options='[[value,"label"],…]'>   click to cycle
//   <button class="act" data-view="…">  change representation (a named view below)
//   <span class="m x">x</span>          math symbol coloured by its semantic variable

export default {
  schema: 'haiz-teach-course/1',
  id: 'free-fall',
  subject: 'physics',
  title: '自由落体运动',
  kicker: '物理 · 必修第一册 · 第二章 第 4 节',
  textbook: {
    edition: '人民教育出版社 2019 年版《普通高中教科书 物理 必修 第一册》',
    location: '第二章 匀变速直线运动的研究 · 第 4 节 自由落体运动',
    checked: '章节名称按教材目录核对；正文、例题与页码未逐页比对，教师使用前请对照所用版次。',
  },
  standard: '《普通高中物理课程标准（2017 年版 2020 年修订）》必修 1：“通过实验，认识自由落体运动规律。结合物理学史的相关内容，认识物理实验与科学推理在物理学研究中的作用。”',
  minutes: 40,
  object: 'freefall',
  legend: [
    ['x', '位移 x', '墨蓝：竖直向下为正'],
    ['v', '速度 v', '朱'],
    ['a', '加速度 g', '琉璃绿'],
    ['t', '时间 t', '黄铜'],
    ['air', '空气阻力', '石灰青'],
  ],
  initial: { h: 1.8, g: 9.786, place: 'haikou', air: 1, dt: 0.05, lanes: ['steel'], t: 0 },

  // Named views: a representation is a set of morph targets, never a picture.
  views: {
    space:  { strobe: 0, unfold: 0, flip: 0, bars: 0, fit: 0, tube: 0, ideal: 0 },
    tube:   { strobe: 0, unfold: 0, flip: 0, bars: 0, fit: 0, tube: 1, ideal: 0 },
    strobe: { strobe: 1, unfold: 0, flip: 0, bars: 0, fit: 0, tube: 0, ideal: 0 },
    unfold: { strobe: 1, unfold: 1, flip: 0, bars: 0, fit: 0, tube: 0, ideal: 0 },
    flip:   { strobe: 1, unfold: 1, flip: 1, bars: 0, fit: 0, tube: 0, ideal: 0 },
    bars:   { strobe: 1, unfold: 1, flip: 1, bars: 1, fit: 0, tube: 0, ideal: 0 },
    fit:    { strobe: 1, unfold: 1, flip: 1, bars: 1, fit: 1, tube: 0, ideal: 0 },
    drag:   { strobe: 0, unfold: 1, flip: 1, bars: 0, fit: 0, tube: 0, ideal: 1 },
  },

  nodes: [
    {
      id: 'question',
      title: '重的物体下落得更快吗？',
      figure: { view: 'space', state: { lanes: ['steel', 'paperball'], h: 1.8, air: 1, t: 0 } },
      read: [
        '把一个 <span class="live pick" data-key="lane0" data-options=\'[["steel","钢球"],["coin","硬币"],["pingpong","乒乓球"]]\'></span> 和一个 <span class="live pick" data-key="lane1" data-options=\'[["paperball","纸团"],["sheet","平放的纸片"],["feather","羽毛"]]\'></span> 从同一高度同时放手。日常经验似乎告诉我们：重的先落地。',
        '公元前 4 世纪的亚里士多德正是这样认为的——通常被概括为“物体下落的快慢由它的轻重决定”。这个看法流传了近两千年。',
        '先别急着相信经验。把同一张 A4 纸揉成 <span class="act" data-set=\'{"lanes":["paperball","sheet"],"t":0}\' data-play>纸团和平放的纸片</span> 再比一次：两者一样重，却一快一慢。',
      ],
      margin: ['质量相同，快慢不同——轻重不是唯一原因。'],
      predict: {
        q: '钢球（约 67 g）和纸团（约 5 g）从 1.8 m 高处同时释放，哪个先落地？',
        options: ['钢球明显先落地', '几乎同时落地', '纸团先落地'],
        answer: 1,
        explain: '按模型计算，钢球用时 0.607 s，纸团 0.641 s：相差 0.03 s 多，人眼很难分辨。真正明显的差别出现在纸团与纸片之间。',
      },
      teach: [
        { say: '先猜：钢球和纸团，谁先落地？', state: { lanes: ['steel', 'paperball'], t: 0 }, view: 'space', poll: true },
        { say: '放手。', play: true },
        { say: '同一张纸：一团、一片。', state: { lanes: ['paperball', 'sheet'], t: 0 }, play: true },
      ],
      ask: ['纸团和纸片质量相同，为什么下落快慢不同？', '如果“重的落得快”成立，把一块大石头和一块小石头绑在一起，会落得更快还是更慢？'],
    },
    {
      id: 'galileo',
      title: '伽利略的推理',
      figure: { view: 'space', state: { lanes: ['steel', 'coin'], h: 1.8, air: 1, t: 0 } },
      read: [
        '伽利略在 1638 年出版的《关于两门新科学的对话》中写下一个推理：假如重的物体落得快，把一块重石头和一块轻石头绑在一起——',
        '轻石头会拖慢重石头，整体应当比重石头<em>慢</em>；可绑在一起的整体比重石头更重，又应当比重石头<em>快</em>。同一个前提推出两个相反的结论，所以前提不成立。',
        '<span class="quote-src">推理指出了矛盾，但没有回答物体究竟怎样下落。伽利略接着用斜面实验“冲淡”重力，研究下落的规律。<span class="source">（据人教版教材“科学足迹”等通行表述整理；“比萨斜塔实验”的史实存疑，本课不采用。）</span></span>',
      ],
      margin: ['从矛盾中否定前提：归谬法。'],
      teach: [
        { say: '把重石头和轻石头绑在一起：会更快，还是更慢？', view: 'space' },
        { say: '两个结论互相矛盾——前提错了。' },
      ],
      ask: ['这个推理否定了“重的落得快”，它是否已经证明了“轻重物体下落一样快”？'],
    },
    {
      id: 'tube',
      title: '抽掉空气',
      figure: { view: 'tube', state: { lanes: ['coin', 'feather'], h: 1.2, air: 1, t: 0 } },
      read: [
        '把一枚硬币和一根羽毛放进一根长约 1.2 m 的玻璃管（牛顿管），把管倒过来：羽毛远远落在后面。',
        '用抽气机慢慢抽掉管里的空气。管内气压 <span class="live air" data-key="airpct" data-min="0" data-max="100" data-step="1" data-digits="0"></span>% 时 <span class="act" data-set=\'{"t":0}\' data-play>再倒一次</span>。气压越低，两者越接近；接近真空时，硬币和羽毛几乎同时落到管底。',
        '物体只在重力作用下，从静止开始下落的运动，叫作<span class="term">自由落体运动</span>。在空气中，如果空气阻力的作用比较小、可以忽略，物体的下落也可以近似看作自由落体运动。',
        '<span class="quote-src">1971 年 8 月 2 日，阿波罗 15 号航天员大卫·斯科特在月球表面同时松开一把锤子和一根羽毛，二者同时落地。<span class="source">NASA Apollo 15 任务记录（公有领域影像）。</span></span>',
      ],
      margin: ['影响快慢的是空气阻力，不是轻重。'],
      predict: {
        q: '把管内空气抽到只剩 1%，硬币和羽毛从管顶下落，哪个先到管底？',
        options: ['硬币先到，差很多', '几乎同时', '羽毛先到'],
        answer: 1,
        explain: '空气密度降到 1% 时，模型给出羽毛的末速度约 6 m/s，1.2 m 只需约 0.5 s，与硬币的差约 0.01 s。',
      },
      teach: [
        { say: '有空气：硬币和羽毛。', state: { lanes: ['coin', 'feather'], air: 1, h: 1.2, t: 0 }, view: 'tube', play: true },
        { say: '抽掉 99% 的空气，再倒一次。', state: { air: 0.01, t: 0 }, play: true, poll: true },
        { say: '定义：只受重力，从静止开始。', state: { air: 0 } },
      ],
      ask: ['定义里的“从静止开始”能不能去掉？向下抛出的石子做的是不是自由落体运动？'],
    },
    {
      id: 'strobe',
      title: '频闪照片里的规律',
      figure: { view: 'strobe', state: { lanes: ['steel'], h: 1.8, air: 1, t: 0, dt: 0.05 } },
      read: [
        '眼睛跟不上下落的物体，照相机可以。在暗室里每隔 <span class="live pick t" data-key="dt" data-options=\'[[0.1,"0.1"],[0.05,"0.05"],[0.03333333333333333,"1/30"]]\'></span> s 闪一次光，同一个钢球在不同时刻的位置就留在同一张底片上——这叫<span class="term">频闪照片</span>。<span class="act" data-view="strobe" data-set=\'{"t":0}\' data-play>拍一张</span>',
        '量出相邻两个像之间的距离 <span class="m x">Δx</span>（图中蓝色）：一段比一段长。再算它们的差（图中绿色）：几乎相等。',
        '在相等的时间间隔里，位移之差是一个定值——这正是<span class="term">匀加速直线运动</span>的特征：<span class="eq"><span class="m x">Δx</span> = <span class="m a">a</span><span class="m t">T</span><sup>2</sup></span>',
      ],
      margin: ['点一下照片上的像，看它是第几次曝光。'],
      teach: [
        { say: '每 0.05 s 闪一次光。', view: 'strobe', state: { t: 0, lanes: ['steel'], h: 1.8, air: 1, dt: 0.05 }, play: true },
        { say: '相邻距离：一段比一段长。' },
        { say: '它们的差：几乎不变。' },
      ],
      ask: ['如果每段的差是 2.45 cm，T = 0.05 s，加速度是多少？'],
    },
    {
      id: 'unfold',
      title: '把时间摊开',
      figure: { view: 'unfold', state: { lanes: ['steel'], h: 1.8, air: 1, dt: 0.05 } },
      read: [
        '频闪照片把不同时刻叠在同一条竖线上。现在把每个像按它被拍下的时刻向右挪开：<span class="act" data-view="unfold">沿时间展开</span>。',
        '竖直的一列点变成一条曲线。纵坐标没有变——每个点仍然对着标尺上的同一个刻度；横坐标是它被拍下的时刻。这就是<span class="term">位移–时间图像</span>，此时“向下”为正。',
        '习惯上让正方向朝上。<span class="act" data-view="flip">换成习惯的方向</span>：同样的点、同样的曲线，只是坐标轴翻了过来。它是一条抛物线：<span class="eq"><span class="m x">x</span> = <span class="frac"><span>1</span><span>2</span></span><span class="m a">g</span><span class="m t">t</span><sup>2</sup></span>',
      ],
      margin: ['照片里的每个像都还在，只是被时间分开了。'],
      teach: [
        { say: '把每个像按时刻向右挪开。', view: 'unfold' },
        { say: '翻成习惯的方向：x 向上。', view: 'flip' },
      ],
      ask: ['图像是抛物线，说明位移与时间是什么关系？'],
    },
    {
      id: 'velocity',
      title: '速度均匀地增加',
      figure: { view: 'bars', state: { lanes: ['steel'], h: 1.8, air: 1, dt: 0.05 } },
      read: [
        '每一小段位移除以 <span class="m t">Δt</span>，是这一小段时间里的平均速度，近似等于这段时间中间时刻的瞬时速度。<span class="act" data-view="bars">让每一段立起来</span>：蓝色的位移段变成朱色的速度柱。',
        '柱顶几乎排成一条直线。<span class="act" data-view="fit">画出它并量斜率</span>：斜率 <span class="m">k</span> 就是速度每秒增加的量——加速度。',
        '自由落体运动是初速度为 0 的匀加速直线运动，加速度叫作<span class="term">自由落体加速度</span>，也叫<span class="term">重力加速度</span>，用 <span class="m a">g</span> 表示：<span class="eq"><span class="m v">v</span> = <span class="m a">g</span><span class="m t">t</span>　　<span class="m v">v</span><sup>2</sup> = 2<span class="m a">g</span><span class="m x">h</span></span>',
        '图中的斜率略小于 <span class="m a">g</span>：模型里保留了钢球受到的微弱空气阻力。<span class="act" data-set=\'{"air":0}\'>去掉空气</span>，斜率就回到 <span class="live g" data-key="g" data-min="1" data-max="10" data-step="0.001" data-digits="3"></span> m/s²。',
      ],
      margin: ['位移段 ÷ Δt = 速度柱。同一段数据，两种读法。'],
      teach: [
        { say: '每一段位移 ÷ Δt = 这一段的平均速度。', view: 'bars' },
        { say: '柱顶连成直线，斜率是多少？', view: 'fit' },
      ],
      ask: ['为什么“平均速度”可以放在这一段时间的中间时刻？'],
    },
    {
      id: 'g',
      title: '各地的 g 不一样',
      figure: { view: 'fit', state: { lanes: ['steel'], h: 1.8, air: 0, dt: 0.05 } },
      read: [
        '在地球上同一地点，一切物体自由下落的加速度都相同；不同地点，<span class="m a">g</span> 略有不同。把地点换成 <span class="live pick" data-key="place" data-options=\'[["haikou","海口"],["beijing","北京"],["equator","赤道"],["pole","北极"],["moon","月球表面"]]\'></span>，<span class="m a">g</span> = <span class="live g" data-key="g" data-min="1" data-max="10" data-step="0.001" data-digits="3"></span> m/s²。',
        '纬度越高，<span class="m a">g</span> 越大：赤道约 9.780 m/s²，两极约 9.832 m/s²。通常计算中取 9.8 m/s²，粗略计算可取 10 m/s²。',
        '<span class="source">地球各地数值由 1980 国际重力公式按海平面估算，不是当地实测值；海口按北纬 20.0° 计算得 9.786 m/s²。月球表面取 1.62 m/s²。</span>',
      ],
      margin: ['g 的方向：竖直向下。'],
      teach: [
        { say: '海口：g ≈ 9.786 m/s²。', state: { place: 'haikou', g: 9.786 } },
        { say: '到北极去。', state: { place: 'pole', g: 9.832, t: 0 }, play: true },
        { say: '到月球去：同样 1.8 m 要落多久？', state: { place: 'moon', g: 1.62, t: 0 }, play: true },
      ],
      ask: ['在月球上从 1.8 m 高处释放，下落时间是地球上的几倍？'],
    },
    {
      id: 'air',
      title: '什么时候可以忽略空气？',
      figure: { view: 'drag', state: { lanes: ['steel', 'pingpong'], h: 15, air: 1, dt: 0.1 } },
      read: [
        '从教学楼五楼的高度（约 <span class="live x" data-key="h" data-min="1" data-max="20" data-step="0.5" data-digits="1"></span> m）同时释放 <span class="act" data-set=\'{"lanes":["steel","pingpong"],"t":0}\' data-play>钢球和乒乓球</span>。虚线是没有空气时的抛物线。',
        '乒乓球越落越偏离抛物线：速度越大，空气阻力越大，加速度越小。速度大到阻力与重力相等时，物体不再加速，这个速度叫<span class="term">收尾速度</span>（拓展内容，不作考试要求）。',
        '所以“自由落体”是一种<span class="term">理想化模型</span>：密度大、体积小、下落距离不太长时，用它计算误差很小；羽毛、纸片、雨滴就不行。',
      ],
      margin: ['理想模型：抓住主要因素，忽略次要因素。'],
      teach: [
        { say: '15 m：钢球与乒乓球。虚线 = 没有空气。', view: 'drag', state: { lanes: ['steel', 'pingpong'], h: 15, t: 0, air: 1, dt: 0.1 }, play: true },
        { say: '乒乓球的曲线为什么越来越“直”？', poll: false },
      ],
      ask: ['雨滴从约 2000 m 高的云层落下，如果按自由落体计算，落地速度是多少？这合理吗？'],
    },
    {
      id: 'measure',
      title: '先算，再放手',
      figure: { view: 'space', state: { lanes: ['steel'], h: 3.2, air: 1, t: 0, dt: 0.05 } },
      read: [
        '现在轮到你。把释放高度调到 <span class="live x" data-key="h" data-min="0.5" data-max="20" data-step="0.1" data-digits="1"></span> m。先别放手：用 <span class="eq"><span class="m x">h</span> = <span class="frac"><span>1</span><span>2</span></span><span class="m a">g</span><span class="m t">t</span><sup>2</sup></span> 算出用时，写在下面。',
        '再按图下的“播放”。觉得太快，就按“慢放”——<span class="m t">t</span> 的读数、小球的位置、<span class="m v">v</span> 的读数，来自同一个计算模型。',
      ],
      margin: ['先写下来，再看结果：写过的猜测才能被检验。'],
      blocks: [
        { type: 'fill', kicker: '我的计算', html: '取 g = 9.8 m/s²，我算出 t = {{t}} s，落地速度 v = {{v}} m/s。' },
        { type: 'compare', kicker: '模型给出', id: 'cmpT', of: 't', model: 'landing', unit: 's', digits: 2 },
        { type: 'check', id: 'half', kicker: '慢放观察', q: '小球落到<b>一半高度</b>时，用了全程时间的多少？', options: ['正好一半', '约 0.71（即 1/√2）', '约四分之一'], answer: 1, explain: '由 h/2 = ½gt₁² 得 t₁ = T/√2 ≈ 0.71T：前一半路程走得慢，用时更长。慢放时看 t 的读数可以验证。' },
      ],
      teach: [
        { say: '先算：3.2 m 要落多久？写下来。', state: { lanes: ['steel'], h: 3.2, t: 0, air: 1 }, view: 'space', poll: true },
        { say: '放手。', play: true },
        { say: '慢放：到一半高度时，t 是多少？', state: { t: 0 }, play: true },
      ],
      ask: ['如果把高度变成原来的 4 倍，下落时间变成原来的几倍？'],
    },
    {
      id: 'summary',
      title: '归纳与应用',
      figure: { view: 'fit', state: { lanes: ['steel'], h: 1.8, air: 0, dt: 0.05 } },
      read: [
        '这一节的三条关系，都来自“初速度为 0、加速度为 <span class="m a">g</span> 的匀加速直线运动”：<span class="eq"><span class="m v">v</span> = <span class="m a">g</span><span class="m t">t</span>　<span class="m x">h</span> = <span class="frac"><span>1</span><span>2</span></span><span class="m a">g</span><span class="m t">t</span><sup>2</sup>　<span class="m v">v</span><sup>2</sup> = 2<span class="m a">g</span><span class="m x">h</span></span>',
        '它们成立的条件：只受重力、从静止开始。空气阻力不能忽略时，要回到右图的虚线和实线去比较。',
      ],
      margin: ['公式是图的另一种写法。'],
      blocks: [
        { type: 'write', id: 'own', kicker: '用自己的话', prompt: '自由落体运动的条件是什么？它的速度、位移怎样随时间变化？', rows: 2 },
        { type: 'check', id: 'v20', q: '石子从 20 m 高处自由下落（g 取 10 m/s²），落地速度约为：', options: ['10 m/s', '20 m/s', '200 m/s'], answer: 1, explain: 'v² = 2gh = 400，v = 20 m/s；也可以先求 t = 2 s，再用 v = gt。' },
        { type: 'check', id: 'ratio', q: '从静止开始，前 1 s、前 2 s、前 3 s 内下落的高度之比是：', options: ['1 ∶ 2 ∶ 3', '1 ∶ 4 ∶ 9', '1 ∶ 3 ∶ 5'], answer: 1, explain: 'h ∝ t²，所以是 1 ∶ 4 ∶ 9。第 1 s 内、第 2 s 内、第 3 s 内的高度之比才是 1 ∶ 3 ∶ 5——频闪照片上的相邻间距正是这样。' },
      ],
      teach: [
        { say: '三条关系，一个前提：v₀ = 0，a = g。', view: 'fit', state: { air: 0 } },
        { say: '20 m 落下，落地速度？', poll: true },
      ],
      ask: ['h ∝ t² 和“相邻相等时间内的位移差恒定”说的是同一件事吗？'],
    },
  ],

  // computed answers for the blocks on the pages (the same model the figure uses)
  evaluate: {
    landing: (s) => landingTime(s.h, { g: s.g, body: BODIES[(s.lanes && s.lanes[0]) || 'steel'], air: s.air }),
  },

  explore: {
    title: '实验台 · 测量重力加速度',
    controls: [
      { key: 'h', type: 'range', label: '下落高度 h', unit: 'm', min: 0.5, max: 20, step: 0.1, color: 'x' },
      { key: 'lane0', type: 'choice', label: '物体', options: [['steel', '钢球'], ['coin', '硬币'], ['pingpong', '乒乓球'], ['paperball', '纸团'], ['sheet', '纸片'], ['feather', '羽毛']] },
      { key: 'compare', type: 'choice', label: '对照', options: [['', '不对照'], ['pingpong', '乒乓球'], ['feather', '羽毛'], ['paperball', '纸团']] },
      { key: 'air', type: 'range', label: '空气密度', unit: '×常压', min: 0, max: 1, step: 0.01, color: 'air' },
      { key: 'place', type: 'choice', label: '地点', options: [['haikou', '海口'], ['beijing', '北京'], ['equator', '赤道'], ['pole', '北极'], ['moon', '月球']] },
      { key: 'dt', type: 'choice', label: '频闪间隔 Δt', options: [[0.1, '0.1 s'], [0.05, '0.05 s'], [0.03333333333333333, '1/30 s']] },
    ],
    views: [['space', '实物'], ['strobe', '频闪'], ['unfold', 'x–t'], ['flip', '换向'], ['bars', 'v–t'], ['fit', '斜率'], ['tube', '牛顿管']],
    record: {
      columns: [['h', 'h / m', 2], ['T', 't / s', 3], ['g', '2h/t² / (m·s⁻²)', 3]],
      note: '每次落地后按“记录”。改变 h 多测几组，记录册会作 h–t² 图并拟合斜率：斜率 = g/2。',
    },
    tasks: [
      '测出 g：至少测 5 组不同的 h，看 h–t² 图上的点是否在一条过原点的直线上。',
      '换成乒乓球，h 取多大时，2h/t² 比 g 小 5% 以上？',
      '到月球上去：同样 1.8 m，下落时间变成多少？',
      '测反应时间：同学捏住直尺上端，你在 0 刻度处准备，看到松手就捏。尺下落 20 cm，你的反应时间是多少？',
    ],
  },

  simplifications: [
    '物体视为质点，只考虑竖直方向的运动；空气阻力按 F = ½ρC_dAv² 计算（C_d 取典型值：球体约 0.47，纸团约 0.8，平放纸片约 1.17），不考虑浮力、风与旋转。',
    '纸片、羽毛实际下落时会翻转飘动，模型只给出竖直方向的平均效果，用于定性对比。',
    '地球各地 g 按 1980 国际重力公式计算海平面值，不含高度与地形修正。',
    '物体在图中按比例绘制；直径小于 14 像素的物体放大显示，位置与时间不受影响。',
  ],
  sources: [
    '人民教育出版社，《普通高中教科书 物理 必修 第一册》（2019），第二章第 4 节。',
    '中华人民共和国教育部，《普通高中物理课程标准（2017 年版 2020 年修订）》。',
    'Moritz, H. (1980). Geodetic Reference System 1980 — 国际重力公式。',
    'Galileo Galilei, Discorsi e dimostrazioni matematiche intorno a due nuove scienze (1638)。',
    'NASA, Apollo 15 Lunar Surface Journal, “The Hammer and the Feather” (1971-08-02)。',
  ],
};
