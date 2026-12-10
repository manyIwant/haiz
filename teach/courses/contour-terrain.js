// HAIZ Teach course descriptor · schema haiz-teach-course/1 (see docs/COURSE-PROTOCOL.md)
// Geography · contour lines and landforms. The terrain is ONE invented elevation field (js/ko/terrain-model.js),
// designed so that each landform appears once and can be verified numerically (tools/verify-terrain.mjs).
import { landmarks, height, profile } from '../js/ko/terrain-model.js';

const M = landmarks();
const z = (k) => Math.round(height(...M[k]));

export default {
  schema: 'haiz-teach-course/1',
  id: 'contour-terrain',
  subject: 'geography',
  title: '等高线与地形',
  kicker: '地理 · 必修第一册 · 第四章 第二节',
  textbook: {
    edition: '人民教育出版社 2019 年版《普通高中教科书 地理 必修 第一册》',
    location: '第四章 地貌 · 第二节 地貌的观察（等高线地形图、山峰、山脊、山谷、鞍部）',
    checked: '章节名称按公开教学设计核对（华南师范大学附中《地貌的观察》教学设计，注明“选自人教版地理必修第一册第四章第二节”）；正文与页码未逐页比对。地形剖面图在初中七年级上册“地形图的判读”中首次学习，本章作为读图技能复习与拓展。海南部分学校使用中图版必修一，对应章节未核实。',
  },
  standard: '《普通高中地理课程标准（2017 年版 2020 年修订）》必修地理 1：“通过野外观察或运用视频、图像，识别 3～4 种地貌，说明其景观的主要特点。”',
  minutes: 40,
  object: 'terrain',
  legend: [
    ['t', '海拔', '黄铜：等高线与读数'],
    ['v', '剖面线 A–B', '朱'],
    ['a', '通视', '琉璃绿：A、B 互相看得见'],
    ['x', '水平距离', '墨蓝'],
  ],
  initial: { A: [0.18, 0.47], B: [0.9, 0.28], yaw: -0.32, exag: 5, mark: '', quiz: false, f: 0 },

  views: {
    map:     { tilt: 0, rise: 0, surface: 0, profile: 0, labels: 0 },
    named:   { tilt: 0, rise: 0, surface: 0, profile: 0, labels: 1 },
    tilt:    { tilt: 1, rise: 0, surface: 0, profile: 0, labels: 0 },
    rise:    { tilt: 1, rise: 1, surface: 0, profile: 0, labels: 0 },
    ground:  { tilt: 1, rise: 1, surface: 1, profile: 0, labels: 1 },
    section: { tilt: 1, rise: 1, surface: 1, profile: 1, labels: 0 },
    flatsec: { tilt: 0, rise: 0, surface: 0, profile: 1, labels: 0 },
  },

  nodes: [
    {
      id: 'slices',
      title: '一张图，一叠水平切片',
      figure: { view: 'map', state: { f: 0, mark: '', quiz: false } },
      read: [
        '右边是一片 10 km × 10 km 的丘陵。把海拔相同的点连成线，就得到<span class="term">等高线</span>；相邻两条等高线的高差叫<span class="term">等高距</span>，这幅图是 100 m。',
        '等高线其实是一叠水平切片的边缘。<span class="act" data-view="tilt">把图斜过来</span>，再<span class="act" data-view="rise">让每条线升到自己的海拔</span>：同一条线上的点一样高，所以每一圈都是平的。',
        '最后<span class="act" data-view="ground">把切片连成地面</span>。纸上的图一直留在下面——山就是从这张图长出来的。也可以用图下的时间轴来回拖。',
      ],
      margin: ['等高线 = 地面与一个水平面的交线。'],
      predict: {
        q: '同一幅图上，等高线越密的地方，坡度——',
        options: ['越缓', '越陡', '与疏密无关'],
        answer: 1,
        explain: '相邻两线的高差都是 100 m。线越密，走过同样的高差需要的水平距离越短，坡就越陡。下一页可以量出来。',
      },
      teach: [
        { say: '这是一幅等高线地形图。', view: 'map', state: { f: 0 } },
        { say: '斜过来，看成从南边望过去。', view: 'tilt' },
        { say: '每条线升到自己的海拔。', view: 'rise' },
        { say: '连成地面：山从图里长出来。', view: 'ground', poll: true },
      ],
      ask: ['两条等高线能不能相交？什么地形会让它们看起来重叠？'],
    },
    {
      id: 'slope',
      title: '疏密与坡度',
      figure: { view: 'named', state: { mark: 'steep' } },
      read: [
        `山峰 A 海拔约 ${z('peakA')} m。它的东坡和西坡，从山顶降到 450 m 左右，走的水平距离相差一倍多。<span class="act" data-set='{"mark":"steep"}'>看东坡</span>　<span class="act" data-set='{"mark":"gentle"}'>看西坡</span>`,
        '把指针移到图上（触屏上点一下），右上角会读出那里的海拔、坡度和相邻等高线的水平间隔。<span class="act" data-view="ground">立起来看</span>，东坡确实更陡。',
      ],
      margin: ['密陡疏缓。'],
      blocks: [
        { type: 'fill', kicker: '读一读', html: '东坡（陡坡）相邻等高线间隔约 {{dSteep}} m，西坡（缓坡）约 {{dGentle}} m。' },
        { type: 'check', id: 'climb', q: '要修一条好走的登山步道，从山脚到山峰 A，应当沿哪一侧？', options: ['东坡：路程最短', '西坡：等高线稀疏，坡度缓', '哪边都一样'], answer: 1, explain: '路程短不等于好走。西坡等高线稀疏，每升高 100 m 走的水平距离更长，坡度更缓。' },
      ],
      teach: [
        { say: '东坡：线很密。', view: 'named', state: { mark: 'steep' } },
        { say: '西坡：线很疏。', state: { mark: 'gentle' } },
        { say: '立起来：哪边陡？', view: 'ground' },
      ],
      ask: ['在实地，等高线稀疏的地方一定适合耕种吗？还要看什么？'],
    },
    {
      id: 'landforms',
      title: '山峰、山脊、山谷、鞍部',
      figure: { view: 'named', state: { mark: 'ridge', quiz: false } },
      read: [
        '<span class="term">山峰</span>：闭合的等高线，中间高、四周低。<span class="term">鞍部</span>：两座山峰之间相对低的地方，像马鞍。<span class="act" data-set=\'{"mark":"saddle"}\'>找到鞍部</span>',
        '<span class="term">山脊</span>：等高线向<b>海拔低处</b>凸出，山脊线是分水线。<span class="term">山谷</span>：等高线向<b>海拔高处</b>凸出，山谷常有河流，是集水线。<span class="act" data-set=\'{"mark":"ridge"}\'>山脊</span>　<span class="act" data-set=\'{"mark":"valley"}\'>山谷</span>',
        '光记口诀容易混。<span class="act" data-view="ground">立起来看</span>：凸向低处的那一串弯，正好是一条伸出来的“背”；凸向高处的，是一道沟。',
      ],
      margin: ['凸低为脊，凸高为谷。'],
      predict: {
        q: '一条河从图中流过，它最可能沿着——',
        options: ['山脊线', '山谷线', '任意一条等高线'],
        answer: 1,
        explain: '水往低处流，汇集在山谷里。山谷处的等高线向海拔高处凸出，河流就沿着这串弯的“尖”往下游流。',
      },
      blocks: [
        { type: 'check', id: 'q1', kicker: '认一认（图中换成编号）', q: '图中 ① 处是什么地形？', options: ['山谷', '山脊', '鞍部'], answer: 1, explain: '① 处的等高线向海拔低处（西南方）凸出，是从山峰 A 伸出的山脊。' },
        { type: 'check', id: 'q2', q: '图中 ③ 处是什么地形？', options: ['山峰', '鞍部', '陡崖'], answer: 1, explain: '③ 在两座山峰之间，沿 A—B 方向它最低，沿垂直方向它最高：这是鞍部。' },
      ],
      teach: [
        { say: '山脊：凸向低处。', view: 'named', state: { mark: 'ridge', quiz: false } },
        { say: '山谷：凸向高处。', state: { mark: 'valley' } },
        { say: '鞍部：两峰之间。', state: { mark: 'saddle' } },
        { say: '换成编号，考考自己。', state: { quiz: true, mark: '' }, poll: true },
      ],
      ask: ['为什么说“山谷是集水线、山脊是分水线”？'],
    },
    {
      id: 'section',
      title: '剖开来看：地形剖面图',
      figure: { view: 'section', state: { A: [0.18, 0.47], B: [0.9, 0.28], mark: '', quiz: false } },
      read: [
        '在图上画一条线 A–B，沿着它竖直切下去，切面的上沿就是<span class="term">地形剖面</span>。右图先在立体地面上竖起这块切面，再把同一组点落到下面的坐标里。',
        '拖动 A、B 两个圆点（或在地面上点一下，移动较近的一端），剖面图跟着变化。剖面图的垂直比例尺通常被放大，图下写着放大了多少倍。<span class="act" data-view="flatsec">回到平面地图上画线</span>',
        '剖面图上加一条从 A 到 B 的视线：视线没有被地面挡住，两点就能<span class="term">通视</span>。',
      ],
      margin: ['剖面线换个位置，剖面就换一张。'],
      blocks: [
        { type: 'fill', kicker: '读剖面', html: 'A 点海拔约 {{zA}} m，B 点约 {{zB}} m；A、B 之间最低处约 {{zLow}} m。' },
        { type: 'check', id: 'vis', q: '把 A 放在山峰 A 西侧山脚、B 放在山峰 B 东侧山脚，两人能否互相看见？', options: ['能', '不能，被山挡住', '无法判断'], answer: 1, explain: '视线要穿过两座山峰之间。只要剖面上有一点高出 A、B 的视线，就看不见——把 A、B 拖过去试试。' },
      ],
      teach: [
        { say: '沿 A–B 竖直切下去。', view: 'section' },
        { say: '同一组点，落进剖面图。' },
        { say: 'A、B 能互相看见吗？' },
      ],
      ask: ['同一条剖面线，垂直比例尺放大 2 倍和放大 10 倍，剖面图的样子有什么不同？哪一个更“真实”？'],
    },
    {
      id: 'use',
      title: '用等高线做决定',
      figure: { view: 'ground', state: { mark: 'valley', quiz: false } },
      read: [
        '等高线图常用来做选址：水库的坝修在<b>山谷的出口、等高线密集处</b>（口小肚大，坝短、库容大）；看日出选在山峰；引水渠沿等高线或从高处向低处修。',
        '地貌观察也要有顺序：先看<span class="term">海拔</span>与<span class="term">相对高度</span>，再看<span class="term">坡度</span>与<span class="term">起伏</span>，最后看山脊、山谷的走向。',
      ],
      margin: ['先整体，后局部。'],
      blocks: [
        { type: 'check', id: 'dam', q: '要在图中修一座小水库，坝址最好选在——', options: ['山峰 A 顶上', '山谷下游、两侧等高线收拢的地方', '鞍部'], answer: 1, explain: '坝要横跨山谷。山谷下游两侧等高线收拢，谷口窄，坝可以修得短；上游谷地开阔，蓄水多。' },
        { type: 'write', id: 'observe', kicker: '我的观察', prompt: '按“海拔—坡度—起伏—山脊山谷走向”的顺序，用三四句话描述这片丘陵。', rows: 3 },
      ],
      teach: [
        { say: '水库坝址选在哪里？', view: 'ground', state: { mark: 'valley' } },
        { say: '按顺序描述这片丘陵。' },
      ],
      ask: ['如果在山谷里扎营，下大雨时可能有什么危险？'],
    },
  ],

  explore: {
    title: '实验台 · 剖面与通视',
    controls: [
      { key: 'exag', type: 'range', label: '垂直夸大', unit: '倍', min: 1, max: 10, step: 1, color: 't' },
      { key: 'yaw', type: 'range', label: '观察方向', unit: '°', min: -60, max: 60, step: 1, color: 'x' },
      { key: 'mark', type: 'choice', label: '标出', options: [['', '不标'], ['peakA', '山峰 A'], ['saddle', '鞍部'], ['ridge', '山脊'], ['valley', '山谷'], ['steep', '陡坡'], ['gentle', '缓坡']] },
    ],
    views: [['map', '地图'], ['named', '注名'], ['rise', '分层'], ['ground', '地面'], ['section', '剖面'], ['flatsec', '平面剖面']],
    record: {
      columns: [['L', '长度 / km', 2], ['zA', 'A / m', 0], ['zB', 'B / m', 0], ['zmax', '最高 / m', 0], ['zmin', '最低 / m', 0], ['vis', '通视', 0]],
      note: '拖动 A、B 画不同的剖面，按“记录”。找出至少一组能通视、一组被挡住的。',
    },
    tasks: [
      '画一条穿过鞍部、连接两座山峰的剖面线：剖面上的最低点在哪里？',
      '画一条横切山谷的剖面线：剖面是什么形状？',
      `把垂直夸大从 1 倍调到 10 倍：山峰 A（约 ${z('peakA')} m）看起来有什么变化？哪一个更接近真实的坡度？`,
    ],
  },

  evaluate: {},

  simplifications: [
    '地形是为教学设计的虚构丘陵（由若干平滑起伏叠加而成），不是某地的实测数据；每种地形都经过数值检验（tools/verify-terrain.mjs）。',
    '没有陡崖：平滑模型里等高线不会重叠，强行画出会误导。',
    '等高线由 64×64 网格插值得到，与解析高程相差不超过 8 m；立体图默认垂直夸大 5 倍，图上标明。',
    '通视按视线高 1.6 m、地面无树木建筑计算，不考虑地球曲率（10 km 内影响小于 8 m）。',
  ],
  sources: [
    '人民教育出版社，《普通高中教科书 地理 必修 第一册》（2019），第四章第二节“地貌的观察”。',
    '中华人民共和国教育部，《普通高中地理课程标准（2017 年版 2020 年修订）》。',
    '华南师范大学附属中学，《地貌的观察》教学设计（2021，statics.scnu.edu.cn），用于核对章节与教学重点。',
    '人民教育出版社，《义务教育教科书 地理 七年级 上册》第一章“地形图的判读”（等高线地形图、地形剖面图的首次学习）。',
  ],
};
