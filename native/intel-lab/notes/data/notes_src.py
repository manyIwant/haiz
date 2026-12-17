# HAIZ Notes Bench · authored note pages (fictional class notes, no real student).
#
# Each page is a list of lines in a small markup. The prefix says what the line IS (gold structure):
#   "# "  chapter heading          "## " sub heading
#   "D: " definition               "F: " formula (math markup, see render.py)
#   "E: " chemical equation        "V: " value with unit
#   "X: " worked example           "M: " method / step
#   "!: " pitfall (易错)           "Q: " question worth reviewing
#   "R: " relation between ideas   "C: " concept point
#   "T: " plain text, not a knowledge point
#   ">: " margin note in the right column (structure: aside), carries its own kind after it, e.g. ">!: "
# Inline markup:
#   ~~x~~  struck through by the student (gold text drops it)
#   ^{..} _{..} \frac{a}{b} \sqrt{..}  in F/E/V/X lines
# Trailing tags:
#   @crit  a key knowledge point; missing it counts as a critical omission
#   @bad   the line is wrong as written (a student slip); a validator should flag it
#
# The "printed" text the student wrote IS the gold. Nothing here is scored against a textbook.
# Split: DEV pages may be looked at while writing the pipeline. TEST pages are sealed by sha256 in
# data/seal.json before the pipeline is written, and run once per frozen pipeline version.

DEV = [
  dict(id="d01", subject="physics", ko="freefall", lines=[
    "# 自由落体运动",
    "D: 物体只在重力作用下从静止开始下落的运动叫自由落体运动 @crit",
    "C: 初速度为零的匀加速直线运动 @crit",
    "F: v=gt @crit",
    "F: h=\\frac{1}{2}gt^{2} @crit",
    "V: g≈9.8m/s^{2}",
    "!: 下落快慢与物体质量无关",
    "X: 例 从20m高处释放 t=2s",
  ]),
  dict(id="d02", subject="math", ko="monotonic", lines=[
    "# 函数的单调性",
    "D: 任意x_{1}<x_{2}都有f(x_{1})<f(x_{2}) 则f(x)在区间上单调递增 @crit",
    "F: f(x)=x^{2}-2x @crit",
    "C: 在(-∞,1)上单调递减 @crit",
    "C: 在(1,+∞)上单调递增 @crit",
    "M: 作差 判断f(x_{1})-f(x_{2})的符号",
    "!: 单调区间不能用并集连接",
  ]),
  dict(id="d03", subject="chemistry", ko=None, lines=[
    "# 氧化还原反应",
    "D: 有元素化合价升降的反应是氧化还原反应 @crit",
    "R: 升失氧 降得还 @crit",
    "E: 2Na+Cl_{2}=2NaCl",
    "C: 还原剂失去电子 化合价升高",
    "!: 置换反应一定是氧化还原反应",
  ]),
  dict(id="d04", subject="biology", ko="membrane", lines=[
    "# 细胞膜的结构",
    "C: 磷脂双分子层构成基本支架 @crit",
    "C: 蛋白质镶在 嵌入或贯穿磷脂双分子层",
    "D: 流动镶嵌模型 @crit",
    "C: 结构特点 具有一定的流动性",
    "C: 功能特点 选择透过性",
    ">!: 别把两个特点写反",
  ]),
  dict(id="d05", subject="physics", ko=None, lines=[
    "# 牛顿第二定律",
    "D: 加速度与合外力成正比 与质量成反比 @crit",
    "F: F=ma @crit",
    "V: 1N=1kg·m/s^{2}",
    "X: 例 m=2kg F=6N 求a a=3m/s^{2}",
    "!: F指合外力 不是某一个力",
  ]),
  dict(id="d06", subject="math", ko=None, lines=[
    "# 等差数列",
    "D: 从第二项起每一项与前一项的差是同一个常数 @crit",
    "F: a_{n}=a_{1}+(n-1)d @crit",
    "F: S_{n}=\\frac{n(a_{1}+a_{n})}{2} @crit",
    "X: 例 a_{1}=2 d=3 求a_{5}=14",
    "Q: 公差d可以是负数吗",
  ]),
  dict(id="d07", subject="geography", ko="earth", lines=[
    "# 地球的自转",
    "C: 方向 自西向东 @crit",
    "V: 周期 23时56分4秒 @crit",
    "C: 北极上空看逆时针",
    "R: 自转→昼夜交替→地方时差异",
    ">C: 太阳日 24小时",
  ]),
  dict(id="d08", subject="english", ko=None, lines=[
    "# Attributive Clauses",
    "C: that / which 指物 who 指人 @crit",
    "C: whose 表示所属",
    "X: The book that I bought is new.",
    "!: 介词后只能用which 不能用that",
  ]),
]

TEST = [
  dict(id="t01", subject="physics", ko="freefall", lines=[
    "# 自由落体",
    "C: 条件 只受重力 从静止开始 @crit",
    "C: v_{0}=0 a=g @crit",
    "F: v=gt @crit",
    "F: h=\\frac{1}{2}gt^{2} @crit",
    "F: v^{2}=2gh",
    "V: 海口g取9.79m/s^{2}",
    "X: 例 石子落地用时3s 下落高度约44m",
    "!: ~~越重下落越快~~ 轻重物体下落一样快",
  ]),
  dict(id="t02", subject="physics", ko="freefall", lines=[
    "# 自由落体运动规律",
    "D: 自由落体运动是初速度为0的匀加速直线运动 @crit",
    "F: h=gt^{2} @bad",
    "F: v=gt @crit",
    "M: 用频闪照片 测相邻间隔位移差",
    "F: Δx=gT^{2}",
    ">Q: 为什么羽毛下落慢",
  ]),
  dict(id="t03", subject="math", ko="monotonic", lines=[
    "# 单调性的定义",
    "D: 设区间I 若任意x_{1}<x_{2} 都有f(x_{1})>f(x_{2}) 称f(x)在I上单调递减 @crit",
    "F: f(x)=-x^{2}+4x @crit",
    "C: 递增区间(-∞,2) @crit",
    "C: 递减区间(2,+∞) @crit",
    "!: 取值要任意 不能只取特殊值",
  ]),
  dict(id="t04", subject="math", ko="monotonic", lines=[
    "# 证明函数单调性",
    "F: f(x)=\\frac{1}{x}",
    "C: 在(0,+∞)上单调递减 @crit",
    "M: 取值 作差 变形 定号 下结论 @crit",
    "X: f(x_{1})-f(x_{2})=\\frac{x_{2}-x_{1}}{x_{1}x_{2}}",
    "!: 不能说在定义域上单调递减",
  ]),
  dict(id="t05", subject="math", ko=None, lines=[
    "# 二次函数的图象",
    "F: y=a(x-h)^{2}+k @crit",
    "C: 顶点(h,k) 对称轴x=h @crit",
    "C: a>0开口向上 a<0开口向下",
    "X: 例 y=2(x-1)^{2}+3 顶点(1,3)",
  ]),
  dict(id="t06", subject="math", ko=None, lines=[
    "# 同角三角函数",
    "F: sin^{2}α+cos^{2}α=1 @crit",
    "F: tanα=\\frac{sinα}{cosα} @crit",
    "X: 例 sinα=\\frac{3}{5} α为锐角 则cosα=\\frac{4}{5}",
    "!: 开方时注意符号由象限决定",
  ]),
  dict(id="t07", subject="chemistry", ko=None, lines=[
    "# 氢气的燃烧",
    "E: 2H_{2}+O_{2}=2H_{2}O @crit",
    "C: 现象 淡蓝色火焰 放热",
    "!: 点燃前要验纯",
    "E: H_{2}+O_{2}=H_{2}O @bad",
  ]),
  dict(id="t08", subject="chemistry", ko=None, lines=[
    "# 物质的量",
    "D: 摩尔质量 单位物质的量的物质所具有的质量 @crit",
    "F: n=\\frac{m}{M} @crit",
    "V: N_{A}≈6.02×10^{23}mol^{-1} @crit",
    "X: 例 18g水 n=1mol",
    "!: 摩尔质量单位是g/mol",
  ]),
  dict(id="t09", subject="chemistry", ko=None, lines=[
    "# 离子方程式",
    "M: 写 拆 删 查 @crit",
    "E: CaCO_{3}+2HCl=CaCl_{2}+H_{2}O+CO_{2}↑ @crit",
    "C: 难溶物 气体 水 不拆",
    "!: 检查电荷守恒和原子守恒",
  ]),
  dict(id="t10", subject="physics", ko=None, lines=[
    "# 欧姆定律",
    "F: I=\\frac{U}{R} @crit",
    "V: 1Ω=1V/A",
    "X: 例 U=6V R=3Ω 则I=2A",
    "!: 只适用于纯电阻电路 @crit",
    ">C: 伏安特性曲线是直线",
  ]),
  dict(id="t11", subject="physics", ko=None, lines=[
    "# 匀变速直线运动",
    "F: v=v_{0}+at @crit",
    "F: x=v_{0}t+at^{2} @bad",
    "F: v^{2}-v_{0}^{2}=2ax",
    "C: 加速度不变的直线运动 @crit",
    "Q: 刹车问题先判断停车时间",
  ]),
  dict(id="t12", subject="biology", ko=None, lines=[
    "# 光合作用",
    "C: 场所 叶绿体 @crit",
    "C: 光反应在类囊体薄膜上 @crit",
    "C: 暗反应在叶绿体基质中",
    "R: 光反应为暗反应提供ATP和NADPH",
    "E: CO_{2}+H_{2}O→(CH_{2}O)+O_{2}",
  ]),
  dict(id="t13", subject="biology", ko="membrane", lines=[
    "# 物质跨膜运输",
    "C: 自由扩散 不需载体 不耗能 @crit",
    "C: 协助扩散 需要转运蛋白 不耗能 @crit",
    "C: 主动运输 需要载体 消耗能量 @crit",
    "!: 胞吞胞吐不属于跨膜运输",
    "X: 例 葡萄糖进入红细胞是协助扩散",
  ]),
  dict(id="t14", subject="geography", ko="earth", lines=[
    "# 地球公转",
    "V: 周期 1恒星年 365日6时9分10秒 @crit",
    "V: 黄赤交角约23°26′ @crit",
    "C: 夏至日太阳直射北回归线",
    "R: 黄赤交角→太阳直射点移动→四季",
  ]),
  dict(id="t15", subject="history", ko=None, lines=[
    "# 商鞅变法",
    "V: 公元前356年开始 @crit",
    "C: 废井田 开阡陌 @crit",
    "C: 奖励耕战 建立县制",
    "R: 变法→秦国富强→统一奠定基础",
    "Q: 为什么商鞅被车裂但新法保留",
  ]),
  dict(id="t16", subject="chinese", ko=None, lines=[
    "# 劝学 荀子",
    "C: 青 取之于蓝 而青于蓝 @crit",
    "C: 于 比 介词 @crit",
    "C: 君子博学而日参省乎己",
    "!: 参 读cān 检验",
    ">T: 背到第三段",
  ]),
]
