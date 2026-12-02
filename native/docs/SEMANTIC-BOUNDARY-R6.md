# HAIZ Intelligence R6 · 字符边界实验

R6 基于 PR #127 的 `f1b2375`。实际基线是 Native 004 Exp.4（2115），包含 RBT3 蒸馏、三头 INT8 学生、WordPiece 重叠窗口、联合切分、豁免证据与一键诊断。Exp.3 作为独立对照，权重来自 `23ee29ccde`。Core 的时间、字段和历史关联继续承担最终结构化工作。

**验收结论。** 小字符模型加 Exp.4 角色头把内部留出集任务 F1 从 59.3% 拉到 68.9%。多事项完整拆分和闲聊过滤下降，泛化豁免仍为 0/12。实验模型用于 Lab，Exp.4 继续承担默认应用推理。

## 方法

- 字符模型从随机权重训练。48 维表示经过四层扩张卷积，跨度覆盖中心前后各 30 个字符。模型读整条消息，长消息用 128 字符窗口、64 字符步长。相邻窗口按上下文覆盖的中点取一次预测。前景标点、空格、换行、未知字与 Emoji 均能映射回 UTF-16 原文。
- Boundary 使用二分类起点标签。Role、Kind 在标注单元的起点计算多任务损失。角色输入不需要先按规则截短。推理继续用 Core 的切分保护与确定性时间解析。可分别运行只使用边界、使用全部三头、使用字符边界加 Exp.4 角色和类别。
- 中文字符级标签有成熟用例。词分割与古文分句的成功属于相邻问题，校园语义还需要附加要求、否定和历史关系。BIOES 可在有稳定实体边界时提供更细的约束。线性 CRF 对转移有帮助，Semi-Markov CRF 和 Pointer/Span 解码需要可靠的段级候选和更复杂的解码。本轮先测二分类和多头共享表示的上限。[Xue, 2003](https://aclanthology.org/O03-4002/) · [EvaHan 2024 序列标注](https://aclanthology.org/2024.lt4hala-1.28/) · [Filtered Semi-Markov CRF](https://aclanthology.org/2023.findings-emnlp.17/)
- 角色或类别头仅提供建议。独立的完成者豁免规则要求整句存在人群和明确「不用重复」动作，疑问句保留。规则只走实验路径。Lab 的历史模拟把先前解析出的事项提供给关系引擎，并展示候选和待确认变更。

## 数据与泄漏审计

| 分区 | 消息数 | 组 ID 数 | 归一化唯一消息 |
| --- | ---: | ---: | ---: |
| Train | 5,037 | 3,873 | 720 |
| Dev | 420 | 82 | 98 |
| Validation | 72 | 12 | 12 |
| Internal holdout | 144 | 24 | 24 |

训练集中有 4,317 条归一化重复行，包括同组写法及旧生成器的重复模板。发现 1 组同文本标签冲突。字符词表只从训练集构造，含 PAD/UNK 共 740 项，留出集 402/3,774 字符走 UNK。训练与留出分区归一化全文重复数、连续六字重合数、近似重复抽查数均为 0。用 Exp.4 的旧训练语料比对则有 6/144 条六字重合，归一化全文和近似重复为 0。短字串比对无法证明语义独立。

旧数据审计复现了 R5 的 10,255 条边界训练消息、1,504 条边界验证消息、15,637 条角色数据与 9,473 条蒸馏辅助数据。统计包括消息长度、样式、样本来源、标签分布、归一化和近似重复。R5 的 Blind 2 曾用于开发验证，Blind 1 和早期旧数据有训练归属；Boundary-N、4-A、4-B 均按回归使用。[分区、来源、覆盖率和重复详情](../intel-lab/r6/artifacts/audit.json) · [标注协议](../intel-lab/r6/ANNOTATIONS.md)

24 个内部留出语义各生成六种写法。研发作者写了训练和留出原稿。训练时未采用留出分区，第一轮留出评分前保存了数据、阈值、模型和评分代码的哈希。词序改写、错别字及同音替换仍需独立扩充。缩写和中英混写作为现有难例维度报告。

## 内部留出结果

匹配采用原文偏移，一条预测最多匹配一个真值。跨两个独立事项的段落记为合并错误。精确边界以 UTF-16 计，同时保留 ±1 偏移的一对一指标。类型分母是成功匹配的事项，时间与字段只对明确标记的真值计分。完整消息要求事项、已标记字段、角色变更和证据全部通过。附加要求提升为事项计为错误。144 条来自 24 组，有关格式的对照以组为单位阅读。

| 路线 | 任务精确率 | 任务召回 | 任务 F1 | 边界 F1 | 完整正确 | 多事项完整 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A Core | 53.2% | 37.9% | 44.3% | 50.0% | 38/144 | 2/54 |
| B Exp.3 | 56.2% | 42.0% | 48.0% | 50.0% | 34/144 | 10/54 |
| Exp.4 | 58.8% | 59.8% | 59.3% | 45.2% | 40/144 | 18/54 |
| C 字符边界单头 + Core | 57.5% | 52.9% | 55.1% | 60.8% | 34/144 | 5/54 |
| D 三头模型，仅用边界 | 60.0% | 56.9% | 58.4% | 54.6% | 37/144 | 6/54 |
| D 字符三头 + Core | 58.8% | 57.5% | 58.1% | 54.6% | 25/144 | 11/54 |
| D 字符边界 + Exp.4 角色和类型 | 65.6% | 72.4% | 68.9% | 54.6% | 41/144 | 15/54 |

混合路线在留出集匹配类型 82/126，字段证据 17/24，变更 11/24，豁免 0/12。附加要求误提为事项 18/60，闲聊误判 5/24。19/394 个证据未通过原文一致性检查，证据为空却产出明确时间的观测为 0。该观测覆盖简单证据约束，虚构字段风险还需要带完整金标的评估。按评分器的范围定义，共 31 个高风险错误，其中包括意外变更、闲聊变更或事项、豁免变成事项。同组输出语义一致率为 4/24。针对性时间探针 3/3，历史变更目标 1/2，整句完成者豁免通过；「已经」规则对 h04/h19 的未见句式仍未泛化。

### 格式与回归

| 写法 | 混合任务 F1 | 消息完整正确 |
| --- | ---: | ---: |
| 单元间标准逗号 | 78.1% | 8/24 |
| 无标点与空格 | 59.7% | 8/24 |
| 空格 | 66.7% | 6/24 |
| 换行 | 70.6% | 5/24 |
| 混合符号与 Emoji | 69.0% | 7/24 |
| 斜杠 | 67.8% | 7/24 |

无标点的任务 F1 比标准逗号低 18.5 个百分点。完全无分隔时边界严格 F1 仅 6.8%，容忍 1 字符为 23.7%。跨写法平均值无法代表连续输入质量。

额外的成对开发回归覆盖句末无标点、同音错字、缩写和口语助词。混合任务 F1 相对同一语义的标准写法分别变化 −5.9、−8.6、+30.0 和 0.0 个百分点，对应 10、4、2、10 组。缩写的两组均未完全正确，样本量不足以推断方向。逐条报告在 `artifacts/perturb.json.gz`，可用 `perturb.mjs RECORDS.jsonl OUTPUT.json` 重跑。

在旧脚本及旧评分定义下，Exp.4 复现 Boundary-N 35/60、4-A 16/32、4-B 20/40。R6 的新评分器对 Boundary-N 把类型、变更和证据计入完整性，Exp.4 得 29/60，混合路线 30/60。使用同一个旧 4-B 评分器，字符单头 16/40、字符三头 18/40、混合路线 23/40。旧题均用于回归。

### 错误样本

| 记录 | 观察与定位 |
| --- | --- |
| h07 无标点 | 「生的」「数的」缺少完整科目名。物品和题号被错切，漏掉数学习题和语文提纲。主要在字符边界和简写覆盖。 |
| h06 无标点 | JPG 后的否定说明与 5MB 附加条件被当成不同语义。缺少稳健的要求归属与合并判定。 |
| h04 与 h19 | 「去年领过」和带对象的「不用再来搬」未被整句豁免规则覆盖。分割错误与豁免措辞扩展都需要解决。 |
| h17 | Emoji 在字符、规则切分和原文偏移层有不同归属。记录严格与容忍分数，原文包含保留的 Emoji。 |
| history-amend | 历史里已有物理实验报告，但「封面写班级姓名」路径产生独立事项或误切。依赖关系候选前的附加要求判断。 |
| history-rumor | 传闻可进入 Core 的取消提议。Lab 和 Core 标为待确认，历史状态不会自动执行。需增加来源可靠性和不确定性硬约束。 |

训练去重消融在首轮留出评分后根据数据审计执行，限于 Dev/Validation。保留每个归一化合成消息每种写法最多一条，训练行由 5,037 降到 1,837。相同随机种子和轮数下，字符层验证边界 F1 从 55.7% 到 74.8%，训练耗时从 15.5 s 到 7.1 s。该候选需要新留出数据确认。本轮未替换冻结的权重。

独立字段 Span Head 和更强教师的重新训练未执行。当前字段精度来自 Core 证据与字符边界协同。R5 已测 RBT3 蒸馏和 hard 学生，保留原有实验记录。[R5 训练与评估](SEMANTIC-BOUNDARY.md)

## 模型、速度与环境

| 产物 | 参数 | INT8 权重 ONNX | FP32 ONNX | CPU 训练 |
| --- | ---: | ---: | ---: | ---: |
| 字符单头 | 81,890 | 86,511 B | 330,482 B | 15.7 s |
| 字符三头 | 82,576 | 88,113 B | 333,708 B | 15.5 s |

INT8 文件在 ONNX 中以 INT8 常量存储权重，用 FP32 激活完成运行。两个模型的 PyTorch 与 FP32 ORT 最大误差小于 0.00001。INT8 与 FP32 在验证集的边界阈值决策一致率均为 100%。字符三头的边界温度校准将验证 NLL 从 0.260 降到 0.128，ECE 从 0.039 到 0.029。角色及类型概率仍缺少可靠的校准。

记录来自 Codex Cloud，Linux x86-64、AMD EPYC 9V74、3 个可见逻辑 CPU。Python 3.12.14、PyTorch 2.8.0 CPU、ONNX Runtime 1.24.3。训练用 2 线程，峰值 RSS 415–418 MiB。ORT CPU 单线程字符三头窗口 p50/p95 为 0.193/0.293 ms。CPU Node/WASM 全链路混合 p50/p95 为 4.58/7.64 ms，Exp.4 为 6.44/10.62 ms。混合使用约 3.89 MB ONNX，另有配置及词表。这些数字只适用于本次云端桌面环境。Mac M5 的 CPU/MPS/MLX、Android 13 vivo S10 的延迟、PSS、热降频均待实测。

模型从随机初始化训练，未用第三方预训练权重。字符模型和 checkpoint 使用 PolyForm Noncommercial 1.0.0；Exp.4 延用 Apache-2.0 权重来源与原始声明。[字符模型声明](../web/public/models/char-boundary/NOTICE.txt) · [Exp.4 权重声明](../web/public/models/clause/NOTICE.txt)

## 验收与复现

在仓库根目录安装后启动本地实验场。

```sh
npm ci --prefix native
npm ci --prefix native/web
(cd native/web && node scripts/ort.mjs)
npm --prefix native/web run dev
```

打开 `http://127.0.0.1:5177/intelligence-lab.html`。默认输入无标点示例；可切换 Exp.4、字符边界、字符三头、混合路线，查看每个模型的候选、最终子句、计时、字段证据和 JSON。支持时间排序、批量导入、失败筛选、模型开关和诊断。桌面/手机 viewport 的 Chromium 实测使用本地 WASM 和 ONNX，测试屏蔽了外部网络请求。

Android SDK 与 JDK 就绪时，在本地构建独立 debug 应用并在测试机启动。环境变量同时控制资源打包及独立包名。

```sh
HAIZ_INTEL_LAB=1 npm --prefix native run build
(cd native/android && HAIZ_INTEL_LAB=1 ./gradlew assembleDebug)
adb install -r native/android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n space.haiz.app.preview.intellab/space.haiz.app.preview.MainActivity \
  --ez haizIntelligenceLab true
```

该入口复用 HaizInfer 后台 ORT 线程，限制为 1 个推理线程，应用开启时按需加载，模型页支持降级、内存、温度及空闲回收。可在飞行模式运行「真机诊断」并导出 ORT 版本、冷启动、PSS、p50/p95、降级数和模型哈希。R6 工具在手机上仍待验收。

```sh
python3 -m venv /tmp/haiz-r6-env
/tmp/haiz-r6-env/bin/pip install -r native/intel-lab/r6/requirements.txt
node native/intel-lab/r6/data.mjs /tmp/haiz-records.jsonl
/tmp/haiz-r6-env/bin/python native/intel-lab/r6/train.py /tmp/haiz-records.jsonl /tmp/haiz-models --mode joint
/tmp/haiz-r6-env/bin/python native/intel-lab/r6/train.py /tmp/haiz-records.jsonl /tmp/haiz-models --mode boundary
sha256sum -c native/intel-lab/r6/artifacts/FREEZE.sha256
TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs \
  native/intel-lab/r6/evaluate.mjs /tmp/haiz-records.jsonl /tmp/haiz-holdout.json holdout
npm --prefix native/web test
```

Mac 内置的哈希核验命令为 `shasum -a 256 -c native/intel-lab/r6/artifacts/FREEZE.sha256`。Mac 上将同一组训练命令分别以 `--device cpu`、`--device mps`、相同种子和新输出目录运行。模型导出和 ORT 校验回到 CPU。Exp.3 行如需复现，将 `23ee29ccde` 的 `native/web/public/models/clause/` 独立导出到一个临时目录，设置 `HAIZ_EXP3_DIR`。重跑去重时先执行 `deduplicate.mjs INPUT OUTPUT`。

研发产物集中在 [R6 训练与评分目录](../intel-lab/r6/) 与 [实验日志、模型 checkpoint 和逐条评分](../intel-lab/r6/artifacts/)。逐条 JSON 经 gzip 压缩。报告保留误差和输出，开发样本只用于调试；真正外部盲测需独立作者按冻结协议交付。

## 下一轮

优先扩大每种难例的原创语义数量，覆盖连写科目简写、共享动作和时间、同一事项多条附加要求、豁免及未授权来源。使用去重候选在新的内部集上测试，加入明确的原文证据金标与跨消息目标。以「保持精确率、同时改善无分隔多事项切分」作为边界部署门槛。当前混合离 95% 精确率和召回目标各差 29.4 和 22.6 个百分点，多事项完整率距 90% 目标差 62.2 个百分点。

### 后续字段验收

Lab 的「实验字段补全」开关独立于上述冻结路线。它用相邻携带清单的已验证跨度给「英语报纸」继承「明天」，并把「每组一份」「封面写全组名字」「附资料来源」挂回研究性学习报告。事项证据仍来自各自的原文区间，时间证据指向清单前项的「明天」。这两种后处理通过了来自研究简报的定向验收，未纳入内部留出结果。独立 Span Head 和开放措辞仍需新的评估。
