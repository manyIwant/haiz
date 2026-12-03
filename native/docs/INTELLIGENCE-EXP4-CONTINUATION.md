# HAIZ Intelligence · Exp.4 持续训练与规模对照

本轮从 PR #131 的 `17fd9ab` 建立独立实验分支。模型质量优先，端侧部署上限 100 MB。实测了 3.8 MB 与 38 MB 两档 Transformer，并保留 R7 字符模型及其联合路线作为对照。

## 权重审计

| 项目 | 审计结果 |
| --- | --- |
| Exp.4 部署版本 | Native 004 Exp.4 / 2115，`student-L2-kd`，3,801,106 B，已核验 SHA-256 `02a17988…dc3f` |
| 训练流程 | [R5 训练提交](https://github.com/manyIwant/haiz/commit/48e027a402cace40475d02ae64594df563b15914) · [CI 运行 46545999170](https://github.com/manyIwant/haiz/actions/runs/46545999170) |
| 训练配置 | `native/intel-lab/ml/r5.json`，RBT3 教师 3 轮，学生 10 轮，学习率 0.0002，seed 0，蒸馏温度 2、α 0.5，边界损失权重 1 |
| 预训练来源 | Apache-2.0 的 [hfl/minirbt-h256](https://huggingface.co/hfl/minirbt-h256/tree/446e1b4012b10946f479563005700c54c9db3f7c) 与 [hfl/rbt3](https://huggingface.co/hfl/rbt3/tree/0aa0527ff4170f29e1dfd3eb6ef60dc67e1bf75c) |
| 学生 Encoder 和 Tokenizer | 256 维、2 层、**8 个注意力头**、128 个位置。训练代码保留 MiniRBT 首尾层，BERT 中文词表裁剪至 8,148 项；发布版词表 `e3d4f323…f82`。注意力维度从部署图的 Reshape 核实 |
| 大模型起点 | [R5 发布的校园 RBT3 教师](https://github.com/manyIwant/haiz/releases/tag/haiz-intel-clause-r5b)，38,116,751 B，SHA-256 `a6e178b3…7f`。768 维、3 层、12 个头、完整 21,128 项词表和 512 个位置 |
| 原始 PyTorch checkpoint | 已检索仓库历史、发布资产及 CI 上传清单。发布脚本只发布 INT8 图、词表、配置和报告。未找到可下载的原始 FP32 checkpoint 或 optimizer state |
| 历史复跑 | 原数据导出已复现，脚本使用原始提交、配置与两份精确预训练修订，并加 checkpoint 保存。Hub 代理在模型元数据请求处返回 403。云端配置拒绝新增 Hugging Face 域名，完整历史训练未开始 |

已实际通过 `recover.py` 将两份发布权重的存储值重建到 PyTorch。对每个继承张量按名字与形状严格加载。Exp.4 恢复 **3,703,312 个参数、43 个张量**。仅新增结构、字段、共享时间、关系和历史头随机初始化。FP32 重建的词、位置、段向量、LayerNorm、两层 BERT 和原三个头均来自 Exp.4；原始量化文件仍是冻结基线和蒸馏源。反量化无法找回已丢失的精度，且原图会动态量化激活。恢复对照的 9 条 paired fixture 中，role 决策一致 9/9、kind 7/9、边界 216/220。两套恢复报告包含误差与结构，避免把重建权重描述为原始 checkpoint。

## 训练与解码

- 数据使用经 R7 审计的 R6 清洗样本、R7 的 174 组结构语义，并新增 30 组训练语义、14 组开发语义、40 组内部留出语义。留出共 160 条，所有通知为虚构。训练、开发、留出按语义组隔离。对 R6 旧训练、R8 训练和开发运行归一化全文及近邻检查，未发现达到阈值的跨分区重复。
- R8 增加条件证据与事项的关联、跨项要求、共享时间、共享对象，以及带干扰项的历史指代。旧分类训练取自 R5 训练分区；旧边界回放取自 R6 去重子集。部分及全量策略使用冻结发布权重的旧 role / kind / boundary 蒸馏。纯继续微调保留旧三头，使用同样的语义片段与旧任务回放。
- 冻结策略仅训练 16,191 个新头参数；部分解冻训练末层及新旧头，共 810,063 个参数；全量微调训练 3,719,503 个参数。额外跑了去除回放及去除蒸馏的部分解冻。RBT3 部分解冻共 7,148,623 个可训练参数，模型总计 37,946,959。各路线 seed 847、5 轮。Exp.4 用 2 个 CPU 线程，RBT3 用 1 个 CPU 线程，云端训练约 6–38 秒、216 秒。
- BERT WordPiece 的跨度映射回原文 UTF-16。联合解码比较多套边界，允许拆分和合并，打分同时查看动作、对象、时间和要求。先建立原文 Span，再预测父片段与共享时间，另用 paired CLS 判断历史候选。模型会列出候选供确认。未经核实的来源、转述、疑问或缺少明确原文变更动作均不能放行变更。实验没有写入已有事项。
- 所有模型在留出首次打分前锁定。新模型借助 R7 已有关系类别和同一评分器。动作–对象指标要求同一事项同时命中两个准确 Span；条件范围也要求命中正确事项内的精确 Span。旧基线缺少的输出按未找到计。历史目标分母只包含可信来源且有标注目标的消息。

## 新内部留出结果

| 路线 | 完整正确 | 任务 F1 | 多事项完整 | 豁免 | 要求归属 | 高风险 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 原始 Exp.4 | 25/160 | 44.3% | 16/68 | 0/24 | 0/48 | 52 |
| R7 字符模型 | 37/160 | 60.4% | 26/68 | 8/24 | 16/48 | 37 |
| Exp.4 + R7 | 40/160 | 64.3% | **34/68** | 8/24 | 18/48 | 33 |
| Exp.4 旧三头继续微调 | 30/160 | 45.6% | 20/68 | 0/24 | 0/48 | 53 |
| Exp.4 新头，Encoder 冻结 | 49/160 | 45.6% | 7/68 | 12/24 | 16/48 | 33 |
| Exp.4 部分解冻 | 54/160 | 48.8% | 8/68 | 12/24 | 19/48 | 31 |
| Exp.4 全部解冻 | 58/160 | 45.7% | 7/68 | 12/24 | 16/48 | 28 |
| Exp.4 部分解冻，逐通道 INT8 | 57/160 | 51.0% | 6/68 | 12/24 | 23/48 | 28 |
| 原始 RBT3 教师 | 36/160 | 65.7% | 29/68 | 0/24 | 0/48 | 51 |
| RBT3 部分解冻，逐张量 INT8 | 77/160 | 66.2% | 23/68 | 16/24 | **33/48** | 15 |
| RBT3 部分解冻，逐通道 INT8 | **78/160** | **72.7%** | 30/68 | **20/24** | 27/48 | **11** |

38 MB 逐通道模型的事项精确率为 70.1%、召回率 75.6%。无标点子集中为 16/40 完整正确、68.2% 任务 F1，同一语义的全部写法输出一致 18/40。精确字段 245/664，动作–对象 27/164，共享动作对象 5/16，共享时间 5/16。条件作用域仍为 **0/16**，可信来源的历史目标排首成功 **9/20**。变更越权放行为 0，余下 11 个高风险错误仍需修正。最强模型仍只完整读对约半数消息。

- **联合解码**。同一 Exp.4 部分解冻权重由逐级切换到联合后，完整正确 21→54，豁免 0→12，高风险 53→31。多事项完整 15→8，切分和结构打分需继续一起改。关闭指针在该路线中没有改变主要结果，关系头证据仍偏弱。
- **回放与蒸馏**。移除回放后完整正确 62/160、任务 F1 45.2%，低于有回放的 48.8%。移除蒸馏后完整正确 61/160、任务 F1 49.5%。较旧的 208 对角色与 85 对类型回归中，有回放和蒸馏保持 168/208、70/85，原始 Exp.4 为 168/208、71/85。单次消融不足以断定教师正则最佳权重。旧边界评分、旧题端到端与新结构评分均保留。
- **字符辅助**。R7 与 Exp.4 联合提高基线任务 F1 和多事项完整率。以 R6 边界辅助 RBT3 的逐张量版，任务 F1 66.2%→56.5%，多事项完整 23/68→17/68，豁免则 16/24→20/24。辅助边界当前适合独立对照。
- **错误归因优先级**。逐通道版最突出问题是条件边界、作用范围、少见对象与跨消息指代。严格无标点边界 F1 37.9%，另有 32 个全部写法合计的边界漏检。完整性仍需提高，默认引擎继续沿用 Exp.4。

## 旧题回归

| 路线 | 4-A 完整 | 4-B 修订规则完整 | R6 完整 / 任务 F1 | R7 完整 / 任务 F1 |
| --- | ---: | ---: | ---: | ---: |
| 原始 Exp.4 | 16/32 | 20/40 | 39/144 · 56.4% | 22/144 · 49.0% |
| R7 字符模型 | — | — | 19/144 · 60.0% | 51/144 · 69.0% |
| Exp.4 + R7 | — | — | 24/144 · 65.2% | 52/144 · 63.0% |
| Exp.4 旧三头继续微调 | 15/32 | 20/40 | 43/144 · 59.2% | 16/144 · 49.2% |
| Exp.4 部分解冻，逐通道 INT8 | 12/32 | 20/40 | 48/144 · 55.9% | 42/144 · 54.4% |
| RBT3 部分解冻，逐通道 INT8 | 14/32 | 22/40 | 37/144 · 67.5% | 61/144 · 72.3% |

4-A、4-B 由旧 Core 读取替换后的旧输出头并使用历史评分逻辑。R6、R7 使用本轮统一评分器，R6 标注映射到结构化评分字段。38 MB 模型相比原始 Exp.4 在 4-B 和 R7 上提高完整正确数，在 4-A 和 R6 上各少答对两条，因而旧能力尚未达到全面保留。[冻结清单与训练产物](../intel-lab/exp4-continuation/artifacts/)中保存开发、留出、旧题的逐条输出。新内部留出由研发作者编写，外部独立验证仍未进行。

## INT8、一致性和资源

逐通道 INT8 按 Embedding 行和线性输出通道量化权重，运行激活为 FP32。RBT3 的 INT8 部署文件 **38,325,180 B**，比逐张量版多 212,772 B。56 条开发样本，RBT3 相对 FP32 的结构决策一致率从 80.7% 提至 98.3%，字段从 82.1% 提至 98.9%。Exp.4 逐通道版的结构与字段一致率均为 99.0%。PyTorch 与 FP32 ONNX 的 RBT3 最大导出差异为约 0.000011。另实测将 Embedding 全表反量化改为选行后反量化；56 条开发样本最大输出差异为 0，云端原生 ORT 单窗 p50 58.8→56.1 ms，保留为复现探针。

云端 x86 Chromium / Node WASM 实验中逐通道 RBT3 全链路 p50/p95 为 **114/324 ms**，逐张量版为 **55/135 ms**，Exp.4 逐通道为 **9/36 ms**。这些时间包含解码和必要的历史配对，受消息构成、线程与运行时影响。RBT3 逐通道路线的 Node 进程 RSS 约 514 MiB，包含运行时与此前实验分配。训练进程 RBT3 峰值 RSS 约 1.4 GiB。手机实时内存、热限频和延迟仍需在设备独立测量。基于准确率，本轮 Lab 提供 38 MB 逐通道 RBT3；手机资源选择需结合实际性能。

## Lab 和离线资源

- 仓库页面为 `/exp4-continuation-lab.html`，也可从 R7 Lab 进入。可切换两档 Transformer，与原始 Exp.4 对照、检查候选结构、点选原文证据、输入历史事项及来源、导出 JSON。首次主动选择 RBT3 时才读取其模型和词表。默认 APK 构建剔除整个实验页面和模型资源。
- 独立打包使用 `node native/web/scripts/build-structure-preview.mjs /tmp/haiz-transformer-lab --transformer`，从该目录运行 `python3 -m http.server 5177 --bind 127.0.0.1` 后打开 `http://127.0.0.1:5177/`。包内包含模型和 WASM。运行时无需外网、订阅或商业 API。
- 已验证桌面、手机尺寸的 Chromium 和模型按需加载、候选切换、原文高亮、JSON 导出。目标设备仍未连接。

## 复现

先安装仓库的 `native` 和 `native/web` 依赖，再在仓库根目录运行。使用可访问精确预训练版本的环境时，运行 `reproduce_exp4.py OUTPUT --kd-only` 可完整重跑历史教师和 L2 蒸馏学生，并保存 checkpoint。历史训练建议使用原 CI 的 Python 3.11、PyTorch 2.5.1、Transformers 4.46.3、ONNX 1.17.0 和 ORT 1.20.1。若已下载原始预训练快照，可提供 `--teacher-dir` 与 `--student-dir`。

```sh
python3 -m venv /tmp/haiz-exp4-env
. /tmp/haiz-exp4-env/bin/activate
pip install -r native/intel-lab/exp4-continuation/requirements.txt
R8=native/intel-lab/exp4-continuation
DEST=/tmp/haiz-exp4-replay
BASE=native/web/public/models/clause
mkdir -p "$DEST/release"
gh release download haiz-intel-clause-r5b --repo manyIwant/haiz --dir "$DEST/release" --pattern 'teacher-rbt3.*'
node native/intel-lab/r6/data.mjs "$DEST/r6.jsonl"
node native/intel-lab/r7/data.mjs "$DEST/r7.jsonl"
node "$R8/data.mjs" "$DEST/r7.jsonl" "$DEST/records.jsonl"
python native/intel-lab/r7/prepare.py "$DEST/r6.jsonl" "$DEST/records.jsonl" "$DEST/curated.json" "$DEST/audit.json"
(cd native/intel-lab && node --import ../web/tests/register.mjs ml/export-data.mjs)
python "$R8/recover.py" "$BASE/model.onnx" "$BASE/vocab.txt" "$DEST/exp4.pt" "$DEST/exp4-recovery.json"
python "$R8/recover.py" "$DEST/release/teacher-rbt3.onnx" "$DEST/release/teacher-rbt3.vocab.txt" "$DEST/rbt3.pt" "$DEST/rbt3-recovery.json"
for mode in frozen partial full continued partial-no-replay partial-no-kd; do
  python "$R8/train.py" "$DEST/exp4.pt" "$BASE/model.onnx" "$BASE/vocab.txt" \
    "$DEST/records.jsonl" "$DEST/r6.jsonl" "$DEST/curated.json" native/intel-lab/ml/data/clauses.jsonl \
    "$DEST/models/$mode" --strategy "$mode"
done
python "$R8/train.py" "$DEST/rbt3.pt" "$DEST/release/teacher-rbt3.onnx" "$DEST/release/teacher-rbt3.vocab.txt" \
  "$DEST/records.jsonl" "$DEST/r6.jsonl" "$DEST/curated.json" native/intel-lab/ml/data/clauses.jsonl \
  "$DEST/models/rbt3-partial" --strategy partial --threads 1
python "$R8/quantize.py" "$DEST/models/partial" "$DEST/records.jsonl" "$DEST/models/partial-per-axis"
python "$R8/quantize.py" "$DEST/models/rbt3-partial" "$DEST/records.jsonl" "$DEST/models/rbt3-per-axis"
TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs "$R8/evaluate.mjs" \
  "$DEST/records.jsonl" "$DEST/models" holdout "$DEST/holdout.json" "$DEST/release"
```

Exp.4 的多头 checkpoint 已保留。RBT3 则保留训练后改变的全部张量，可用 `checkpoint_patch.py restore BASE DELTA OUTPUT` 重建完整 checkpoint。重建后的 71 个张量均与本轮训练 checkpoint 逐值一致。发布模型衍生权重来源与许可证见 [NOTICE](../web/public/models/exp4-structure/NOTICE.txt)。
