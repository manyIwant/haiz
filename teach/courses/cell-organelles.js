// HAIZ Teach course descriptor · schema haiz-teach-course/1 (see docs/COURSE-PROTOCOL.md)
// Biology · organelles and how they work together. One cell object (js/ko/cell.js), several readings.
export default {
  schema: 'haiz-teach-course/1',
  id: 'cell-organelles',
  subject: 'biology',
  title: '细胞器之间的分工合作',
  kicker: '生物学 · 必修 1 · 第 3 章 第 2 节',
  textbook: {
    edition: '人民教育出版社 2019 年版《普通高中教科书 生物学 必修 1 分子与细胞》',
    location: '第 3 章 细胞的基本结构 · 第 2 节 细胞器之间的分工合作（细胞器之间的分工、细胞器之间的协调配合、细胞的生物膜系统）',
    checked: '节名按多家公开教学资源的标题核对（“人教版（2019）必修1 3.2 细胞器之间的分工合作”）；正文、插图与页码未逐页比对。海南部分学校可能使用苏教版或北师大版，对应章节未核实。',
  },
  standard: '《普通高中生物学课程标准（2017 年版 2020 年修订）》概念 2.1.4：“阐明细胞内具有多个相对独立的结构，担负着物质运输、合成与分解、能量转换和信息传递等生命活动。”',
  minutes: 40,
  object: 'cell',
  legend: [
    ['x', '双层膜', '墨蓝：线粒体、叶绿体、核膜'],
    ['a', '单层膜', '琉璃绿：内质网、高尔基体、溶酶体、液泡、细胞膜'],
    ['t', '无膜', '黄铜：核糖体、中心体'],
    ['v', '分泌蛋白', '朱：一个蛋白质分子的路线'],
  ],
  initial: { kind: 'animal', sel: '', f: 0, yaw: 0 },

  views: {
    schem:    { solid: 0, membrane: 0, focus: 0, path: 0 },
    solid:    { solid: 1, membrane: 0, focus: 0, path: 0 },
    focus:    { solid: 0, membrane: 0, focus: 1, path: 0 },
    solidfocus: { solid: 1, membrane: 0, focus: 1, path: 0 },
    membrane: { solid: 0, membrane: 1, focus: 0, path: 0 },
    path:     { solid: 0, membrane: 0, focus: 0, path: 1 },
  },

  nodes: [
    {
      id: 'whole',
      title: '一个细胞，一座工厂',
      figure: { view: 'schem', state: { kind: 'animal', sel: '' } },
      read: [
        '右边是 <span class="live pick" data-key="kind" data-options=\'[["animal","动物细胞"],["plant","植物细胞"]]\'></span> 的示意图。细胞质里悬浮着许多有形态的结构，叫<span class="term">细胞器</span>；它们之外的胶状部分叫<span class="term">细胞质基质</span>。',
        '课本上的示意图是一个<b>切面</b>。<span class="act" data-view="solid">把它立起来</span>：细胞是有厚度的，细胞器分布在不同深度，切面只碰到了其中一层。拖动立起来的细胞可以转一转，<span class="act" data-view="schem">再放回切面</span>。',
        '点图中的任何一个结构，下方会写出它的名称、有几层膜和主要功能。核糖体、囊泡、中心体太小，图中放大画出；其余大致按比例，比例尺 5 µm。',
      ],
      margin: ['示意图是切面，不是“压扁的细胞”。'],
      predict: {
        q: '动物细胞和高等植物细胞相比，下面哪一项是植物细胞<b>特有</b>的细胞器？',
        options: ['线粒体', '叶绿体', '核糖体'],
        answer: 1,
        explain: '叶绿体只存在于能进行光合作用的植物细胞中（根尖等部位的细胞也没有）。线粒体和核糖体动植物细胞都有。切换成植物细胞看看还多了什么、少了什么。',
      },
      teach: [
        { say: '动物细胞：这是一个切面。', view: 'schem', state: { kind: 'animal', sel: '' } },
        { say: '立起来：细胞有厚度。', view: 'solid' },
        { say: '换成植物细胞：多了什么？', view: 'schem', state: { kind: 'plant', sel: '' }, poll: true },
      ],
      ask: ['为什么说示意图上的每个细胞器“只是被切到的那一部分”？'],
    },
    {
      id: 'roles',
      title: '各司其职',
      figure: { view: 'focus', state: { kind: 'animal', sel: 'mito' } },
      read: [
        '<span class="act" data-set=\'{"sel":"mito"}\'>线粒体</span>：有氧呼吸的主要场所，内膜折叠成嵴。<span class="act" data-set=\'{"sel":"rer"}\'>内质网</span>：粗面内质网附着核糖体，加工蛋白质；光面内质网合成脂质。',
        '<span class="act" data-set=\'{"sel":"golgi"}\'>高尔基体</span>：加工、分类、包装蛋白质。<span class="act" data-set=\'{"sel":"lyso"}\'>溶酶体</span>：细胞的“消化车间”。<span class="act" data-set=\'{"sel":"ribo"}\'>核糖体</span>：合成蛋白质，没有膜。<span class="act" data-set=\'{"sel":"centro"}\'>中心体</span>：与有丝分裂有关，也没有膜。',
        '植物细胞里还有 <span class="act" data-set=\'{"kind":"plant","sel":"chloro"}\'>叶绿体</span> 和 <span class="act" data-set=\'{"kind":"plant","sel":"vacuole"}\'>液泡</span>。点一下，图会把它放大到原来的位置旁边，周围的细胞仍然留着。',
      ],
      margin: ['结构与功能相适应：嵴增大了内膜面积。'],
      blocks: [
        { type: 'check', id: 'cristae', kicker: '结构与功能', q: '线粒体的内膜向内折叠形成嵴，这对它的功能有什么意义？', options: ['使线粒体更容易分裂', '增大内膜面积，为有关的酶提供更多附着位点', '储存更多的水'], answer: 1, explain: '有氧呼吸的一些反应在内膜上进行，需要酶。嵴增大了膜面积，这是“结构与功能相适应”的例子。' },
        { type: 'fill', kicker: '归类', html: '具有双层膜的结构：{{two|wide}}；没有膜的细胞器：{{none|wide}}。' },
      ],
      teach: [
        { say: '线粒体：动力车间。', view: 'focus', state: { kind: 'animal', sel: 'mito' } },
        { say: '高尔基体：加工与发送。', state: { sel: 'golgi' } },
        { say: '叶绿体：只有植物细胞有。', state: { kind: 'plant', sel: 'chloro' } },
      ],
      ask: ['心肌细胞和腹肌细胞，哪一种含线粒体更多？为什么？'],
    },
    {
      id: 'membranes',
      title: '数一数有几层膜',
      figure: { view: 'membrane', state: { sel: '' } },
      read: [
        '<span class="act" data-view="membrane">按膜的层数重新着色</span>：墨蓝是双层膜（线粒体、叶绿体、核膜），绿色是单层膜（内质网、高尔基体、溶酶体、液泡），黄铜色没有膜（核糖体、中心体）。',
        '细胞膜、核膜和各种细胞器膜，在组成和结构上很相似，在结构和功能上紧密联系，共同构成细胞的<span class="term">生物膜系统</span>。细胞壁不是生物膜。',
      ],
      margin: ['同一张图，换一种颜色就是一种分类。'],
      predict: {
        q: '核糖体和中心体没有膜。下面哪种细胞器也没有膜？',
        options: ['溶酶体', '都有膜，只有这两种没有', '液泡'],
        answer: 1,
        explain: '在必修 1 涉及的细胞器中，没有膜结构的只有核糖体和中心体。溶酶体和液泡都是单层膜。',
      },
      teach: [
        { say: '按膜的层数着色。', view: 'membrane', state: { sel: '' } },
        { say: '哪些没有膜？', poll: true },
      ],
      ask: ['为什么说生物膜把细胞分成了许多“小区室”？这对细胞有什么好处？'],
    },
    {
      id: 'secretion',
      title: '一个分泌蛋白的旅程',
      figure: { view: 'path', state: { kind: 'animal', sel: '', f: 0 } },
      read: [
        '科学家把含 <sup>3</sup>H 标记的亮氨酸注射进豚鼠胰腺腺泡细胞，追踪放射性出现的位置（同位素标记法）：约 3 min 出现在附有核糖体的内质网中，约 17 min 出现在高尔基体中，约 117 min 出现在靠近细胞膜的囊泡和细胞外。',
        '按图下的“播放”，或拖动时间轴：一个蛋白质分子在<span class="term">核糖体</span>上开始合成，进入<span class="term">内质网</span>加工，由<span class="term">囊泡</span>运到<span class="term">高尔基体</span>，再由囊泡运到<span class="term">细胞膜</span>，与细胞膜融合后分泌到细胞外。全过程需要<span class="term">线粒体</span>提供能量（图中线粒体周围的红圈）。',
      ],
      margin: ['时间读数来自实验，路线来自推理。'],
      blocks: [
        { type: 'fill', kicker: '排一排', html: '分泌蛋白依次经过：核糖体 → {{s1}} → {{s2}} → 细胞膜。' },
        { type: 'check', id: 'mem', q: '在这个过程中，内质网膜、高尔基体膜、细胞膜的面积会怎样变化？', options: ['三者都变大', '内质网膜减小、高尔基体膜基本不变、细胞膜增大', '三者都不变'], answer: 1, explain: '内质网出芽形成囊泡，膜减少；高尔基体接收一批囊泡、又送出一批，膜面积前后基本不变；囊泡与细胞膜融合，细胞膜增大。' },
      ],
      teach: [
        { say: '一个分泌蛋白，从哪里出发？', view: 'path', state: { f: 0, sel: '' } },
        { say: '播放：3 min、17 min、117 min。', play: true },
        { say: '谁提供能量？' },
      ],
      ask: ['如果用药物破坏高尔基体，分泌蛋白会停留在哪里？'],
    },
    {
      id: 'together',
      title: '归纳：分工与合作',
      figure: { view: 'solid', state: { kind: 'animal', sel: '' } },
      read: [
        '细胞器之间既有分工，又有合作：核糖体合成、内质网加工、高尔基体再加工与包装、囊泡运输、线粒体供能，细胞核控制着整个过程。生物膜系统让这些活动在不同区室里同时进行，互不干扰。',
      ],
      margin: ['分工让效率更高，合作让整体成立。'],
      blocks: [
        { type: 'write', id: 'own', kicker: '用自己的话', prompt: '以分泌蛋白为例，说明“细胞器之间既有分工，又有合作”。', rows: 3 },
        { type: 'check', id: 'apply', q: '下列物质中，属于分泌蛋白的是：', options: ['呼吸酶', '血红蛋白', '胰岛素'], answer: 2, explain: '胰岛素由胰岛 B 细胞合成后分泌到细胞外，是分泌蛋白；呼吸酶和血红蛋白在细胞内起作用。' },
      ],
      teach: [
        { say: '分工：每个细胞器做什么？', view: 'solid', state: { sel: '' } },
        { say: '合作：一个蛋白质串起了它们。' },
      ],
      ask: ['用“工厂”比喻细胞有什么好处？这个比喻在哪里不够准确？'],
    },
  ],

  explore: {
    title: '实验台 · 观察与分类',
    controls: [
      { key: 'kind', type: 'choice', label: '细胞', options: [['animal', '动物细胞'], ['plant', '植物细胞']] },
      { key: 'sel', type: 'choice', label: '放大', options: [['', '不放大'], ['nucleus', '细胞核'], ['mito', '线粒体'], ['rer', '粗面内质网'], ['golgi', '高尔基体'], ['lyso', '溶酶体'], ['chloro', '叶绿体'], ['vacuole', '液泡'], ['centro', '中心体']] },
    ],
    views: [['schem', '切面'], ['solid', '立体'], ['focus', '放大'], ['membrane', '膜的层数'], ['path', '分泌蛋白']],
    record: {
      columns: [['kind', '细胞', 0], ['name', '结构', 0], ['mem', '膜', 0]],
      note: '点一个结构，按“记录”。把动物细胞、植物细胞各自特有的结构都记下来。',
    },
    tasks: [
      '找出植物细胞有、动物细胞没有的三种结构。',
      '找出动物细胞有、高等植物细胞没有的结构。',
      '在“立体”视图里转动细胞：为什么同一个细胞切在不同位置，示意图会不一样？',
    ],
  },

  evaluate: {},

  simplifications: [
    '细胞与细胞器的形状、数量、位置为示意，不对应某一种具体细胞；“立体”视图是一块有厚度的切片，不是完整的细胞。',
    '尺寸大致按比例（细胞约 20 µm，细胞核约 6 µm，线粒体约 0.7 µm × 2 µm）；核糖体（约 25 nm）、囊泡、中心体放大绘制。',
    '分泌蛋白的路线是一个分子的示意；3 / 17 / 117 min 是教材所引实验中放射性出现的大致时间，动画的速度不与实际时间成比例。',
    '细胞骨架、过氧化物酶体等未画出；植物细胞取高等植物的叶肉细胞（有叶绿体、无中心体）。',
  ],
  sources: [
    '人民教育出版社，《普通高中教科书 生物学 必修 1 分子与细胞》（2019），第 3 章第 2 节。',
    '中华人民共和国教育部，《普通高中生物学课程标准（2017 年版 2020 年修订）》。',
    'Jamieson, J. D. & Palade, G. E. (1967). Intracellular transport of secretory proteins in the pancreatic exocrine cell. J. Cell Biol. 34: 577–596（教材“分泌蛋白的合成和运输”所引实验的原始研究之一）。',
    'Alberts, B. et al., Molecular Biology of the Cell（细胞器尺寸的数量级）。',
  ],
};
