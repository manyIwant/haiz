# HAIZ Unified · 冻结评测与持续训练

[冻结协议与指纹](frozen.md) · [产品验证](../product/README.md) · [逐条结果及输出](results/evaluation.gz) · [机器可读指标](results/metrics.json)

300 个虚构语义情境，共 330 条消息。连续消息的两轮属于同一个情境。场景由同一研究流程独立撰写，先于推理冻结，未经外部作者验证。按完整原文归一化核对可访问的历史语料 23,844 条，零重合。新训练补充和轻量分类器单独检查了留出集重合。所有候选沿用原评分器和原金标。

| 配置 | 完整 / 330 | 严格 / 330 | 事项召回 | 额外 / 遗漏 | 高风险消息 | 需审核 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| R9 全量版 | 240 | 234 | 90.00% | 51 / 29 | 20 | 115 |
| 冻结 Unified | 237 | 230 | 89.31% | 50 / 31 | 19 | 118 |
| Unified + 聊天/待办分类器 | 243 | 236 | 89.31% | 44 / 31 | 19 | 120 |
| Unified + R9 续训 INT8 | 236 | 230 | 89.31% | 46 / 31 | 15 | 195 |
| Unified + R9 续训 FP32 | 238 | 232 | 90.00% | 41 / 29 | 15 | 202 |
| Unified + 仅回放续训对照 | 227 | 220 | 86.21% | 50 / 40 | 16 | 155 |
| Unified + 仅训练字段头 | 235 | 228 | 89.31% | 52 / 31 | 18 | 145 |
| Unified 使用 R10 Biaffine | 226 | 218 | 84.83% | 39 / 44 | 14 | 86 |
| Unified 使用 R10 GPLinker | 229 | 221 | 85.17% | 38 / 43 | 14 | 83 |
| Unified + R10 仅补字段（两种头结果一致） | 237 | 230 | 89.31% | 50 / 31 | 19 | 118 |
| Unified + 扩展结构候选 | 240 | 232 | 88.97% | 48 / 32 | 18 | 118 |
| Unified + 扩展候选和待办判别 | 247 | 239 | 88.97% | 41 / 32 | 18 | 121 |

统计分类器用 50 组成对虚构消息训练和校准，80 条训练、20 条组隔离验证。只对低可信单事项且没有历史变更的消息提出待核对。36.36% 的独立集消息需要人工确认，基线为 35.76%。完整率从 71.82% 升到 73.64%，严格语义从 69.70% 升到 71.52%。错新增占系统提出事项的 14.52%，涉及 38/330 条消息。高风险涉及 19/330 条消息。旧 56 条回归从 44/56 升到 45/56，保留 44/44。另一个先前冻结的产品集从 20/28 升到 21/28，保留 20/20。分类器目前只参与研究对照。

例如「昨天舞台上那个红盒看起来像是放领夹麦的」在冻结版产生「昨天舞台上那个红盒」建议，分类器保留原文为待核对。它未找回遗漏事项，且未减少该评测定义的高风险。豁免与否定是主要高风险类别。

续训直接继承 PR #133 的 R9 PyTorch checkpoint，追加 48 条结构训练样本和 8 条开发样本，种子 1847，末层加任务头约 715 万参数，3 轮、每轮 40 步、分层学习率、早停、旧任务回放与旧教师监督。回放对照用同样配方，保持原训练资料。验证在第 2 轮选优，训练配方、最佳轮、曲线、数据和导出指纹都在 `results/`。续训比仅回放多 9 条完整正确、少漏 9 个事项，并将正确时间证据从基线 142/238 提高至 149/238。人工确认从 118 增至 195，FP32 也为 202。两种精度表现说明人工确认增加主要发生在模型续训阶段。旧 56 条回归保留 43/44，低于 98% 阈值。该候选不进入实验 APK。

R10 作主模型时，Biaffine 正确字段归属从 477 增至 513，完整率和召回都下降。R10 仅补充同角色、唯一归属且原文可验证的字段时，两版均将字段归属提高到 483，完整事项数不变。加上一个捐赠模型仍在端侧 100 MB 以内，但本次补充收益不足以增加约 38 MB 权重及二次推理。

R9 原始候选计划的 Oracle 完整上限是 262/330，严格语义 253/330。默认计划失败的 90 条中，68 条没有可用的完整候选。学习重排仅使用既有 612 条训练消息和 36 条开发消息，训练得 2,471 个选择对。原 R9 解码 240/330，重排 243/330，修复 9 条、丢失 6 条。旧 36 条诊断从 31 降到 30。重排保留为对照，下一步优先拓宽正确结构候选。

利用动作和条件的字段边界候选，以及少量高评分的备选角色，R9 候选 Oracle 从 262 提高到 272/330，严格语义从 253 提高到 265/330。每条平均候选数从 2.56 增至 4.80。实际安装基线之外的对照把扩大候选和轻量分类器组合，修复 12 条、丢失 2 条。完整率 74.85%，严格语义 72.42%，全会话完整 217/300。高风险 18/330（5.45%），错新增占预计事项 13.71%，涉及 35/330 条消息。召回较冻结版少一个任务，旧 56 条仍保留 44/44。该组合未进入 APK。INT8 版本与解码的逐消息 Oracle 上限为 270/330，证明只增加路由或模型切换尚无法达到验收目标。

对扩大候选继续训练相同的重排器，开发集增加 2 条完整正确，却额外遗漏 6 个事项，主评测也从 243 降至 234。要求开发集召回不得回退后，校准选择更高的切换门槛，主评测无净增益。两种训练结果完整存放。

## 前瞻确认

模型选项锁定后再次冻结 [32 条通知](confirmation.tsv)，来自 29 个新情境，覆盖闲聊和待办、多事项、条件与豁免以及来源和历史变更。指纹 `2291e2a1855abc4384fccf7710d254334f686cf45efa063cfb615a2d1c9759e6`。对比 1,284 条可访问训练和历史评测消息，零归一化重合。两路单独确认后，基线与扩大候选都完整 21/32，轻量分类器及组合均为 22/32。新修复的是「昨晚抄了半天方格数字，原来最左边那列只是序号」被当作待办，旧正确保留 21/21，召回保持 26/31，人工确认从 10/32 到 11/32。该实验没有观察到扩大候选的独立净收益。原文「要是查阅证没带拿临时查阅条」仍被错识别为豁免，显示条件与免除的判别需要更丰富的对照监督。

[确认集原始对照](results/confirmation.gz) · [确认集指标](results/confirmation.json)

## 条件与豁免专项对照

在上轮 48 训练消息和 8 条开发消息之外，新增 48 条最小语义对训练消息和 8 条开发消息。继承同一 R9 可训练权重，仅更新字段头与语义角色头共 20,763 个参数，冻结 Encoder，继续回放。种子 1847，第 2 轮选优，验证条件精确跨度 3/18。INT8 为 38,325,180 字节。[配置](results/scope-recipe.json) · [曲线](results/scope-curves.json) · [导出对照](results/scope-export.json)

先冻结 20 个未见专项情境（指纹 `05a8f42204a8c663589ad697fbd68805be7088199ad47cd70d153422819322c3`），再运行同一个评分器。两版均完整 9/20，严格语义从 8 降到 7，高风险从 3 增至 4，待确认从 8 增至 14。匹配事项且提醒标记为待审核的条件待办仍为 1/6。旧主评测回归完整 236/330、旧 56 条回归保留 43/44。进一步加强条件跨度监督没有改善最终的角色和作用域，尤其容易把非条件字段也推为条件。保留此候选作诊断。[新专项逐条对照](results/scope-prospective.gz) · [主集回归](results/scope-regression.json)

### 事项数量与候选复核

预测任务数量的字符分类器在 612 条旧训练消息上按语义组五折交叉验证，36 条旧开发消息用于控制漏报和高风险。它在 330 条主集仅判对 100 条任务数，原 R9 扩展候选首选为 267 条。选择候选后，原始 R9 完整结果由 243 降至 233，错加由 49 增至 61，回归确认集由 21/32 降至 20/32。已锁定的 0、1、2、3+ 四档在训练集与主集的分布差异显著：训练有 243 条双事项，主集有 39 条。用正确数量选择已有候选的 Oracle 为 266/330，说明可靠计数有潜在作用，现有分类器未能做到。[训练参数与逐条对照](results/task-count.gz)

Qwen3-4B Q5 在冻结主集每类按固定哈希抽取三条有分歧的样本，选择由 R9 解码产生的最多四份结果。33 条全部输出合法候选编号。首选基线 24/33、教师选择 19/33、候选 Oracle 26/33。教师修复 2 条并丢失 7 条原正确，额外事项 4→7，漏掉事项 3→7。保留证据、候选和真实回复供 Lab 检查。[选择记录](results/teacher-choices.json)

### 严格条件证据与专项教师

增加条件原文边界及任务归属的精确评价。旧报告的「条件待办」统计命中任务且提醒进入审核，不能替代边界和归属。330 条上冻结 Unified 为 0/34 个精确条件且归属正确。其中 17 个所属事项未匹配、13 个缺条件字段、4 个边界偏离。现有字段头继续训练会增加误标。单独训练字符边界模型在同一主集未找到精确条件；明确条件连接词加已有原文动作的辅助支路得到 3/34，假条件为 47 个，仍不足以进入产品。专项确认集该支路为 1/6。[逐条作用域诊断](results/grammar-scored.gz) · [字符边界模型](results/learned-scope.gz)

Qwen3-8B Q4 改用只输出条件与触发行动的 Schema，运行原通知、发信人上下文和原文逐字核验。它在 24 条分层抽样上找到 15 个金标条件中的 11 个正确字段和行动归属，冻结 Unified 为 0/15。原始教师有 8 个多余或错误关系，典型错误是把「明早六点四十五以后」当成触发条件。基于 253 条旧短语训练、27 条旧短语校准的时间/条件过滤器保留 10 个正确关系、剩 2 个错误关系。

第二批 20 条先冻结通知中，教师只有 2/6 个正确归属，原始错误关系 12 个，过滤后仍为 11 个。只给已有事项补字段在两批分别新增 2 个、0 个正确关系。用通过过滤的条件和行动证据重新选择 R9 候选，限制为目标附近的变化，不动其它事项。24 条上没有切换，20 条上切换三次，原始 R9 解析完整由 8 条增到 9 条，少漏 2 个事项，高风险仍为 4 条。这是云端的辅助实验。错误范围和独立集表现目前不足以做蒸馏或纳入安装包。[24 条教师原始输出](results/teacher-conditions.json) · [20 条专项原始输出](results/teacher-conditions-prospective.json) · [过滤器](results/time-condition-gate.gz) · [候选复核记录](results/teacher-routed-prospective.json)

把时间过滤器试用于冻结 Unified 自身的条件预测，主集只去掉 3/51 个预测中的假条件，2 条消息没有其它触发审核的原因。这是对冻结输出的反事实诊断，未改变提醒和学生交互。

这三次教师运行封存了完整逐条 JSON、模型指纹、运行配置和耗时。24 条和 20 条任务条件的耗时中位数分别为 17.4 秒和 22.3 秒，峰值约 6.0 GiB。输入为原冻结集，运行命令沿用 [云端推理入口](../product/README.md)，选项分别为 `--choices` 与 `--conditions`。前两次确定性抽样由脚本生成，第二批条件运行覆盖全部 20 条。[运行归档](results/teacher-specialists.tar.gz)

### 从整条原文恢复条件待办

从 R9 全参数可训练 checkpoint 提取冻结的 768 维词元特征。在 708 条旧训练消息上学习事项、条件、动作的六个起止预测，52 条开发消息用于选择阈值 0.43。增设 24 条前瞻确认消息，覆盖条件、否定豁免、闲聊、传闻及多事项。在训练启动前提交并冻结该集，指纹为 `8b8a278d9bd8b976000a8ea960ff957f0d6ba7ecc69ecd49dae9f348cda197d1`。训练数据 SHA-256 为 `8b9936e417a5d2e5c83772abd1d53a8f4dcf54e3e0604ed5d34bc0ad23e6edf8`，随机种子 817。训练使用既有可训练权重和人工编写的虚构样本。

| 330 条冻结评测 | 完整 | 严格 | 事项召回 | 错加 / 遗漏 | 高风险消息 | 待确认 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 冻结 Unified | 237 | 230 | 89.31% | 50 / 31 | 19 | 118 |
| Unified + 条件事项恢复 | 239 | 232 | 90.00% | 50 / 29 | 19 | 118 |
| 已验证的扩展候选 + 待办判别 | 247 | 239 | 88.97% | 41 / 32 | 18 | 121 |
| 条件恢复 + 扩展候选 + 待办判别 | 249 | 241 | 89.66% | 41 / 30 | 18 | 121 |

两条新增匹配都来自曾被保留为不确定的完整事项。「要是卡槽弹不出来按面板右下角的复位键」恢复原文条件「要是卡槽弹不出来」和原文动作「按」。「如果发现篮球已经漏气标记器材间维修卡」恢复原文条件和动作「标记」。研究路由要求确认来源、动作与条件原文互不重叠、候选完全覆盖一个原有结构，以及不触碰否定、历史变更和被其它结构引用的事项。恢复结果仍需用户确认。原本正确的 237 条全部保留，旧 56 条中的 44 条原正确全部保留。组合配置在旧 56 条上完整 45 条。

24 条新确认消息在统一评分下仍为完整 11/24、严格 10/24、精确条件归属 0/10。原 20 条专项也未改善。硬负样本配对模型使用三折交叉拟合，同时引入条件边界近似反例。在 330 条上仅找回一个精确条件，24 条确认集只得到一个范围近似且动作匹配的候选。

词元映射能够覆盖主集全部 34 组标注的边界。原最低 0.08 分门槛上，事项两端通过 6/34、动作通过 6/34、条件通过 12/34，完全正确的事项、条件和动作仅有 2/34 进入候选。降低候选门槛到 0.02，24 条确认集有两个完全正确的组合进入候选，实际选择仍为 0/10 个精确条件，完整保持 11/24。后置条件、一个条件跨多个动作及紧邻独立事项的例子仍需扩大候选覆盖，并改进候选评分。[边界诊断](results/condition-heads-boundaries.gz) · [低门槛消融](results/condition-heads-loose.gz)

研究头投影已导出为 18,959 字节的 ONNX，CPU ONNX Runtime 对比线性权重误差上限 8.6e-6。头只接收 R9 共享 Encoder 的隐藏状态。浏览器回放来自云端 PyTorch 提特征和原 Unified 评分器。当前 APK 沿用冻结权重。

[逐条对照](results/condition-heads-independent.gz) · [指标与回归](results/condition-heads-metrics.json) · [24 条实际结果](results/condition-heads-prospective.gz) · [训练及模型权重](results/condition-heads-proposals.gz) · [ONNX](results/condition-heads.onnx) · [ONNX 校验](results/condition-heads.json)

复现使用原始 R9 checkpoint、冻结词表及固定训练输入。将早期 56 条回归导出为 JSONL 后，可以追加 `--suite regression /tmp/regression.jsonl`，使评测对旧消息也实际预测。下列命令里的冻结文件先按各自协议导出。

```sh
p=native/intel-lab/unified
python "$p/prepare.py" /tmp/conditional-prospective.jsonl \
  --fixture "$p/next/conditional-proposal-prospective.tsv" --count 24
python "$p/next/prepare_training.py" "$ORIGINAL_RECORDS" /tmp/conditional-train.jsonl \
  --extra "$p/next/scope-train.txt" \
  --exclusions /tmp/independent.jsonl /tmp/conditional-prospective.jsonl /tmp/scope-prospective.jsonl
python "$p/next/conditional_proposals.py" "$R9_CHECKPOINT" "$FROZEN_R9_DIR/vocab.txt" \
  /tmp/conditional-train.jsonl /tmp/condition-predictions.json \
  --checkpoint-sha da2e9cb66c7c73e9020ba96ec79b689e068a85d9e901ddb21a08d62f1a669bc6 \
  --suite independent /tmp/independent.jsonl --suite prospective /tmp/conditional-prospective.jsonl
python "$p/next/export_condition_heads.py" /tmp/condition-predictions.json /tmp/condition-heads.onnx
HAIZ_CONDITION_PROPOSALS=/tmp/condition-predictions.json \
  HAIZ_REVIEWED_SET_SHA256=ecf1af1d13d03de17e9895fd0d2479cacfbc956d207dc4484efbc54c31385583 \
  TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs "$p/evaluate.mjs" \
  /tmp/independent.jsonl native/intel-lab/pretrained/results/diagnostics.json.gz \
  "$FROZEN_R9_DIR" /tmp/condition-output.gz /tmp/previous.jsonl
```

### 增加不同类型的条件与反例

再次增加 46 条独立编写的训练通知和 8 条开发通知，覆盖后置条件、并列条件、作用域结束、普通时间、否定豁免及消息来源。训练总量从 708 到 754，合并数据指纹 `10ed29b1359f3b0e806aa82f6d5ff90f0298b8d486f88605043a8d325151dd7f`。对照同时测试新增开发数据与原始 52 条固定校准数据。两种配置均选出 0.76 阈值，主集精确条件由 2 倒退至 0，24 条确认集中各有一个精确组合进入候选，却未通过最终选择。另冻结 12 条专项核验，原配置和扩充配置均未找回 6 个条件中的任一个，完整均为 6/12。已有权重和候选保持独立。此轮多样性扩充没有解决长期目标所需的召回问题。

[新增数据](condition-coverage-train.txt) · [12 条新增核验原文](condition-coverage-audit.tsv) · [训练与消融](results/condition-coverage-matched.gz) · [逐条统一对照](results/condition-coverage-audit.gz)

### 联合学习动作条件与跨度

保持已完成的 R9 Encoder 冻结。使用 754 条人工编写的训练消息、60 条开发消息和种子 817，训练非线性跨度头与双线性关系头。目标既包括事项、条件、动作起止位置，也包括某个条件和哪个动作配对。训练有 123 个正关系，且同一消息中另一个事项的动作可提供负例。关系损失系数为 0.65，第 11 轮选优。另训练无关系损失对照，第 7 轮选优。两个 checkpoint 均包括优化器、学习率计划和 Python、PyTorch 种子状态。

| 330 条冻结通知 | 完整 | 严格 | 事项召回 | 错加 / 遗漏 | 高风险消息 | 需审核 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 冻结 Unified | 237 | 230 | 89.31% | 50 / 31 | 19 | 118 |
| 上轮条件起止头 | 239 | 232 | 90.00% | 50 / 29 | 19 | 118 |
| 联合模型及关系分数 | 241 | 234 | 90.69% | 50 / 27 | 19 | 120 |
| 同一模型移除关系分数 | 241 | 234 | 90.69% | 50 / 27 | 19 | 118 |
| 只训练跨度的模型 | 241 | 234 | 90.69% | 50 / 27 | 19 | 118 |
| 新跨度、扩展结构候选与待办判别 | 251 | 243 | 90.34% | 41 / 28 | 18 | 121 |

主集完全正确的事项、条件和动作组合进入候选的覆盖由 2/34 增到 19/34。独立训练的无关系损失对照同样有 19/34，说明这部分提升主要来自跨度模型。经过原有门禁后，冻结 Unified 精确条件归属 0/34，联合模型 8/34，移除关系分数 7/34，单独训练跨度 6/34。联合模型找回 4 条事项，保留主集原正确的 237/237。合用待办分类与扩展候选后，旧 56 条回归保留原正确 44/44，主集保留 235/237。冻结版权重和安装包无变更。

新冻 18 条中，联合模型含 7/12 组完全正确的候选，首三名有 4/12，最终阈值选择到 1/12 个完全正确的事项、条件和动作。该条消息还包含另一个独立豁免，整条保护门禁将它挡下。首三名里的另外三组分别涉及原版切成多个片段（两组）和来源未独立核实（一组）。因此新集最终完整仍为 6/18、精确条件归属 0/12。上轮 24 条确认集完整仍为 11/24，漏事项少一条。对照使用同一套评分器。[新集原文与逐条输出](results/link-condition-prospective-results.gz) · [门禁逐条诊断](results/link-condition-routing-new.json)

在给定条件和动作的正确位置时，18 条新集中有 7 个条件对应多个可能的动作。关系头答对 4/7，按原文距离选最近动作答对 7/7。在主集的 4 个有歧义的条件中，两者均为 4/4。这是使用正确位置的诊断，真实推理仍须预测位置。对预测的跨度直接加距离分数，以及要求两个模型完全同意，均未进一步提高完整正确率。只补充既有事项条件的路线在主集补对 3 个条件，完整数持平，新集仍未补回。

联合研究头为 69,751 参数，ONNX 282,134 字节。ONNX Runtime 与 PyTorch 两份输出的最大绝对差分别约 2.6e-6、2.4e-6。它接收 R9 的共享原文特征，以后接入 Android 仍需要复用 Encoder 隐藏状态的实际验证。

[完整评分](results/link-condition-unified.json) · [精确条件评分](results/link-condition-scope.gz) · [给定位置诊断](results/link-condition-oracle.gz) · [联合 checkpoint](results/link-condition-linked.pt) · [对照 checkpoint](results/link-condition-control.pt) · [ONNX](results/link-condition-head.onnx) · [校验清单](results/link-condition-checksums.txt)

训练与推理可在原云端 CPU 环境复现。冻结的训练输入由 `prepare_training.py` 使用原 R9 记录、`scope-train.txt` 与 `condition-coverage-train.txt` 生成。`link_conditions.py` 接收可训练 R9 checkpoint、词表和预先指定的冻结集。使用 `--epochs 14 --link-loss .65 --suite independent /tmp/independent.jsonl --suite new /tmp/link-condition-prospective.jsonl`；把关系损失设为 0 运行同架构对照。`project_condition_linker.py --mode spans` 将输出转换成既有 Unified 评测入口的数据格式，`HAIZ_CONDITION_PROPOSALS` 指向它。原训练、阈值和逐条候选包含在 [联合归档](results/link-condition-linked.gz) 和 [仅跨度归档](results/link-condition-control.gz)。

### 受限的条件事项片段合并

在两个已训练的模型给出完全相同的事项、条件与动作原文后，尝试合并源自一个条件待办的 R9 片段。首版在回归中把独立的附加要求吞进事项，调整后只合并无分隔标点的相邻结构，并保护有外部引用、时间关系或独立动作的片段。调整后才冻结另一批 12 条通知，指纹 `dc166072e4739f83db56e506bc30b6228fa39823f43ecbc50b1112023104669e`，与此前训练和留出文本零精确重合。新核验集完整从 4/12 提高到 5/12，严格条件原文及归属从 0/8 提高到 2/8。错加事项从 9 降到 8，遗漏从 6 降到 5，高风险仍为 2，待确认仍为 9 条。18 条配对确认集完整仍为 6/18。规则和阈值没有基于这 12 条再调整。

330 条主集中，片段合并单独接入后完整 **242/330**，严格 **235/330**，事项召回 91.03%，错误新增 48，保留 237/237 条原本正确的消息。与扩展候选和待办分类合用后达到 **252/330** 完整、**244/330** 严格、召回 **90.69%**。新增错误事项 39 个，占输出 12.91%；高风险涉及 18/330 条，需确认 121/330 条。合用配置在旧回归完整 45/56，原正确 44/44 保留。主集已参与此前实验分析，新 12 条才是本次门禁调整的前瞻确认。总体还未达到产品验收值。

[最终逐条结果](results/link-condition-final.gz) · [最终指标](results/link-condition-final.json) · [最终精确条件归属](results/link-condition-final-scope.gz) · [12 条前瞻回放](results/link-condition-merge-audit.gz) · [12 条前瞻指标](results/link-condition-merge-audit.json)

## 复现

在仓库根用同一词表和权重运行。环境变量可以传入已经冻结的新数据和模型指纹。无教师输出参与续训。

```sh
p=native/intel-lab/unified
r=native/intel-lab/rbt3-continual
old=native/intel-lab/pretrained/results/diagnostics.json.gz
python "$p/next/freeze.py" /tmp/independent.jsonl
python "$p/prepare.py" /tmp/previous.jsonl
python "$p/prepare.py" /tmp/product.jsonl --fixture "$p/product/cases.tsv" --count 28
sha=ecf1af1d13d03de17e9895fd0d2479cacfbc956d207dc4484efbc54c31385583
HAIZ_REVIEWED_SET_SHA256="$sha" TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs \
  "$p/evaluate.mjs" /tmp/independent.jsonl "$old" "$FROZEN_R9_DIR" /tmp/baseline.gz /tmp/previous.jsonl /tmp/product.jsonl
python "$p/next/learn_directive.py" /tmp/directive.json --collision /tmp/independent.jsonl /tmp/previous.jsonl /tmp/product.jsonl
node "$p/next/evaluate-directive.mjs" /tmp/directive.json /tmp/baseline.gz /tmp/learned.gz
python "$p/next/prepare_training.py" "$ORIGINAL_RECORDS" /tmp/continual.jsonl \
  --exclusions /tmp/independent.jsonl /tmp/product.jsonl /tmp/previous.jsonl "$PR136_JSONL"
python "$r/train.py" "$R9_CHECKPOINT" /tmp/continual.jsonl "$R6_JSONL" "$CURATED_JSON" "$CLAUSE_JSONL" \
  "$FROZEN_R9_DIR/vocab.txt" "$RBT3_TEACHER" /tmp/continual-run \
  --strategy partial --epochs 3 --patience 2 --steps 40 --threads 2 --layerwise --focus-conditions
python "$r/export.py" /tmp/continual-run/best.pt /tmp/continual.jsonl "$FROZEN_R9_DIR/vocab.txt" /tmp/continual-onnx
```

回放对照使用 `$ORIGINAL_RECORDS` 替换续训语料。INT8 结果通过校验 `clause-model.json` 和实际权重得到。将该文件给出的 SHA-256 赋给 `HAIZ_CANDIDATE_SHA256`，按相同命令执行评分。重排先用 `oracle-plans.mjs` 从 R9 推理导出各套候选并留存原文、排序依据与评分，再运行 `rerank_plans.py`。R10 作字段提供方时将真实的 R10 推理归档和模型 SHA-256 分别赋给 `HAIZ_FIELD_DONOR_ARCHIVE` 和 `HAIZ_FIELD_DONOR_SHA256`。

## 分句重推与漏项候选诊断

另冻 26 个虚构情境、28 条消息。新集 JSONL SHA-256 为 `65c3aefc010de1869081d1208d0808b2762d86fd124943f5b43d3ade040e285a`，与 834 条可重建 R9 记录及 366 条现有留出通知零归一化重合。恢复时发现原夹具的两条历史消息标为了初始化步骤，在首次模型推理前修正并重新冻结。标准排版的标点来自同一夹具编译器，独立作者尚未核验。

用 APK 提取并校验的原始 R9 和 Core 分别推理整条消息及 2–4 个标点窗口。局部证据使用 UTF-16 坐标映射回原文。独立窗口不学习新参数。候选覆盖沿用现有事项匹配器，同时区分原始字段检出和精确字段归属。对照只允许已核实来源、单一整句任务覆盖多个窗口且每窗 R9 与 Core 都支持独立事项的无时间、条件或历史关联结构进入原门禁。

| 诊断 | 新集冻结 Unified | 主集最佳组合 | 旧回归最佳组合 |
| --- | ---: | ---: | ---: |
| 漏项 | 14 | 27 | 5 |
| 整句 R9 已有匹配候选 | 0 | 5 | 0 |
| 分句有匹配候选 | 7 | 3 | 0 |
| 仅分句有匹配候选 | 7 | 1 | 0 |
| 适用窗口中的漏项有精确动作和对象归属 | 3 | 0 | 0 |
| 漏项原文不完整落入任一窗口 | 5 | 21 | 3 |

保守对照在三组均没有切换。新集完整和严格均为 11/28，事项召回 19/33，额外 10，高风险消息 2，待确认 8。新集 21 条额外调用的云端 CPU 中位耗时 187 ms。局部跨度可找回分隔清楚的任务候选，但对主集的大多数漏项缺少有效边界。已有整句候选的漏项也应与候选生成错误分开处理。APK 未采用此对照。

从已有研究 APK 提取 `assets/public/models/rbt3-fields/r9/` 到 `$FROZEN_R9_DIR`，准备 Node 依赖，然后执行：

```sh
p=native/intel-lab/unified
python -B "$p/prepare.py" /tmp/clause-window.jsonl --fixture "$p/next/clause-window-prospective.tsv" --count 28
TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs "$p/next/clause-window.mjs" \
  "$FROZEN_R9_DIR" /tmp/clause-window.jsonl 65c3aefc010de1869081d1208d0808b2762d86fd124943f5b43d3ade040e285a \
  "$p/next/results/link-condition-final.gz" /tmp/clause-window.gz /tmp/clause-window-metrics.json
```

[冻结原文](clause-window-prospective.tsv) · [逐条候选、门禁和输出](results/clause-window.gz) · [完整指标](results/clause-window.json) · [校验清单](results/clause-window-sha256.txt)

## 逐事项置信门禁

沿用 `10ed29b1359f3b0e806aa82f6d5ff90f0298b8d486f88605043a8d325151dd7f` 标注集。复用冻结 R9 的扩展解码及 Unified，逐候选训练接受分数。结构特征包括 Core 跨模型重合、R9 字段置信、原文局部语气与事项位置。另一配置叠加候选内字符 1–2 元特征。带附属结构或被其它事项引用者受保护。若有足够反证，该事项降为待核对，保留证据坐标与历史结构。六个模式均使用随机种子 817，校准目标为保持全部旧开发和留出真实候选，再优先压低高风险。

754 条训练通知得到 321 个匹配和 103 个额外候选，60 条旧开发及 186 条旧留出得到 133 个匹配、111 个额外候选。六个配置降低阈值到能拦截误报时，至少一个真实事项会同时受影响。锁定的结构门禁没有触发，参数文件 2,102 字节。新冻 28 条、26 个情境，JSONL SHA-256 为 `b83464d8c6cdd1ce343e0920d6df4c0f80c7b8faff66c16207aae044b193408c`。与 1,394 条可重建训练和留出记录零归一化重合。实际完整 21/28、严格 18/28、事项召回 18/23、额外 3、高风险 1、需确认 10。主集最佳组合和旧回归逐条保留。校准数值显示现有的候选分数尚不能安全替代作用域判断。

[新冻原文](veto-prospective.tsv) · [输出和逐项得分](results/veto-results.gz) · [评分](results/veto-results.json) · [可训练状态及资料](https://github.com/manyIwant/haiz-intelligence-weights/tree/612b77d/unified-candidate-veto)

使用归档的冻结 JSONL 或按 `prepare_training.py` 重建训练资料。Node 与两个模型沿用上述环境。Python 使用 numpy 2.3.5、scikit-learn 1.8.0 和 joblib。

```sh
p=native/intel-lab/unified
s="$p/next"
python -B "$p/prepare.py" /tmp/veto-prospective.jsonl --fixture "$s/veto-prospective.tsv" --count 28
TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs "$s/capture-veto.mjs" \
  "$FROZEN_R9_DIR" "$ARCHIVE/risk-corpus.jsonl" 10ed29b1359f3b0e806aa82f6d5ff90f0298b8d486f88605043a8d325151dd7f /tmp/veto-training.gz train
TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs "$s/capture-veto.mjs" \
  "$FROZEN_R9_DIR" /tmp/veto-prospective.jsonl b83464d8c6cdd1ce343e0920d6df4c0f80c7b8faff66c16207aae044b193408c /tmp/veto-prospective.gz prospective
node --import ./native/web/tests/register.mjs "$s/candidate-veto.mjs" features /tmp/veto-training.gz /tmp/veto-features.json
OPENBLAS_NUM_THREADS=1 python -B "$s/train_veto.py" /tmp/veto-features.json /tmp/veto-model
node --import ./native/web/tests/register.mjs "$s/candidate-veto.mjs" score /tmp/veto-model/model.json \
  "$s/results/link-condition-final.gz" /tmp/veto-prospective.gz "$s/results/clause-window.gz" /tmp/veto-results.gz /tmp/veto-results.json
```

## 字符序列与来源对照

使用 CRFsuite 线性链 CRF 从原文字位预测 BIO 标签。训练输入为 754 条已有虚构标注。联合版共享角色和字段路径，分离版分别学习两条路径。两者均使用相邻字符、双字符、标点以及从训练动作归纳的词表。动作、对象、条件和标点边界以原始 UTF-16 位置复核。CRF 仅生成候选，历史变更、时间继承和附加关系仍需产品引擎决策。

32 条前瞻确认集先冻结（JSONL SHA-256 `1d4526cb2d198df775b1f810571f5bb8b0fe7153bb14ca84887a3f1bb5051fa0`）。带来源的联合 CRF 提议了扩展 R9 漏掉的 19 个事项中的 4 个，2 个有精确动作和对象。原始结构评分的高风险为 18/32，主要来自未经历史门禁的变更误猜。训练分布中 43 条标为正式来源，全部是取消或改期。867 个真实待办均来自训练时来源未知的记录。怀疑来源标签在该训练集编码了角色或采集路径，因此固定语料、超参数和训练程序，单独移除该特征。新冻 30 条通知，JSONL 指纹 `915274a1e2adaa374471ffe54ad63e69040d5a89faba8f0d478442a71cb21d1f`，与 1,454 条重建资料无归一化重合。

| 30 条新通知 | 完整 | 严格 | 事项匹配 / 额外 / 漏掉 | 精确动作和对象 | 高风险消息 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 扩展 R9 + Unified | 20 | 17 | 19 / 8 / 10 | 1 / 29 | 0 |
| 联合模型含来源 | 15 | 14 | 19 / 4 / 10 | 13 / 29 | 11 |
| 联合模型移除来源 | 16 | 15 | 22 / 9 / 7 | 14 / 29 | 3 |
| 两个去源模型的动作对象候选交集 | 13 | 8 | 16 / 3 / 13 | 14 / 29 | 0 |

去源交集在新集覆盖原先 10 个漏项中的 3 个，三者都保留精确动作和对象，其中一个条件归属精确。主集 27 个漏项中，联合去源模型覆盖 22 个，交集覆盖 14 个，8 个有精确动作对象。交集表仅保留两种模型字位完全一致且同意动作对象的候选，未执行 Unified 路由，并丢弃其它结构，因此其原始完整率用于诊断。去源三个模型文件共 3,741,600 字节，可作端侧预算估算。没有测量 Android 推理。当前正验证如何复用联合模型的召回，同时保护基线的来源和历史语义。

[32 条冻结通知](sequence-prospective.tsv) · [30 条冻结通知](source-blind-prospective.tsv) · [初始输出](results/sequence-results.gz) · [带来源对照](results/source-control-results.gz) · [去源候选和对照](results/source-blind-results.gz) · [完整模型和训练记录](https://github.com/manyIwant/haiz-intelligence-weights/tree/8b139dd/unified-character-sequence)

在同一云端 Python 环境安装 `python-crfsuite==0.9.12`。下列命令复现去源对照，去掉 `--omit-source` 复现带来源模型。归档中的 `source-blind-baseline.gz` 由 `capture-veto.mjs` 对相同 30 条运行获得。

```sh
s=native/intel-lab/unified/next
python -B "$s/sequence_crf.py" "$ARCHIVE/risk-corpus.jsonl" /tmp/sequence-model --omit-source \
  --suite main "$ARCHIVE/main.jsonl" --suite prospective "$ARCHIVE/source-blind-prospective.jsonl"
node --import ./native/web/tests/register.mjs "$s/score-sequence.mjs" /tmp/sequence-model/predictions.gz \
  "$ARCHIVE/source-blind-prospective.jsonl" "$s/results/link-condition-final.gz" \
  "$ARCHIVE/source-blind-baseline.gz" /tmp/source-blind-results.gz /tmp/source-blind-results.json
```

以 `--product-validation` 构建研究 Lab 后打开「事项候选回放」，可按通知文字和类别筛选，检查原输出、局部候选、置信分数及模型分歧。

## 一致候选的实际路由

在已有扩展 R9 的基础上，让两个去源 CRF 都支持的行动和对象进入冻结 Unified 门禁。允许对齐的待核对恢复、分界清楚且不重叠的事项补充，以及保留全部已知范围和原有引用的双事项拆分。路由拒绝来源未核实、历史变更、传闻、相邻否定、时间继承或存在外部归属的候选改写。进入的事项等待确认。

预先冻结 28 条消息、26 个情境，指纹为 `aba0fcad4979971c1ca9f5966e4f039ce69c3a768e4ae2e251874efa4052b9d7`，与已检查的 1,484 条训练和留出消息无归一化重合。新集有 21 个一致候选，没有通过实际路由。实际完整 10/28、严格 9/28、事项召回 19/33、错加 6、高风险 1、待审核 10。主集修复 5 条、未丢失扩展配置原 240 条正确，严格语义 232→237、召回 258/290→263/290、额外 48、高风险 18。旧 56 条维持 44 条完整。这 5 次恢复全是把已有待核对改为待办，拆分没有触发。上一最佳组合在这 5 条里完整 2 条。研究路由还需要在新的独立评测中证明净收益。

`replay_sequence.py` 使用已归档的 `sequence-blind-model`，验证模型和语料指纹，再生成新集和旧回归的实际候选。沿用资源归档 `unified-character-sequence/routing/` 的两个逐条候选文件可直接复测：

```sh
s=native/intel-lab/unified/next
TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs "$s/route-sequence.mjs" "$FROZEN_R9_DIR" \
  "$ARCHIVE/routing/sequence-route-prospective.jsonl" "$ARCHIVE/routing/sequence-route-predictions.gz" \
  "$ARCHIVE/sequence-blind-model/predictions.gz" "$ARCHIVE/routing/sequence-regression-predictions.gz" \
  "$s/results/link-condition-final.gz" /tmp/sequence-route-results.gz /tmp/sequence-route-results.json
```

[新冻结通知](sequence-route-prospective.tsv) · [逐条路由证据](results/sequence-route-results.gz) · [完整指标](results/sequence-route-results.json)

## 否定词与动作的局部作用域

本轮使用 246 条历史标注校准「否定操作先于同一窗口动作」证据。保留引号、条件边界、已有动作归属和历史结构。对比快层或负向字段支持的门禁，以及兼容 3、7、10 字符间距的对照。候选只有在不丢失历史开发匹配事项、完整结构和证据的条件下采用。

只有证据复核或 3 字距的两种路由在历史开发均不触发。7 字距在开发去掉一个误报，另损失一个真实事项。10 字距总共损失两个真实事项。选择控制组。32 条前瞻通知 JSONL SHA-256 `6e07d60fc849b9f672d30c48b828a5a728807b49d4b56b85099c3cb85c2bf3c4`，与 1,512 条已审查记录无完全归一化重合。新集没有候选满足局部作用域条件，原配置 17/32 完整、15/32 严格、事项召回 11/21、错加 6、高风险 6、待核对 16。主集 14 个因非执行表述造成的风险中，2 个能找到受限的动作邻距证据。直接学习负向结构的边界是下一项实验。

沿用逐事项门禁归档的 `veto-training.gz`，由 `capture-veto.mjs` 对冻结 TSV 编译结果运行，分别生成校准和前瞻输入。运行 `evaluate-polarity.mjs calibrate CAPTURE.gz LOCK.json`，再运行 `evaluate-polarity.mjs score LOCK.json link-condition-final.gz FRESH.gz FRESH_SHA OUT.gz METRICS.json`。Node 入口沿用 `--import ./native/web/tests/register.mjs`。

[冻结通知](polarity-prospective.tsv) · [校准锁定](results/polarity-lock.json) · [逐条证据](results/polarity-results.gz) · [完整指标](results/polarity-results.json)

## 负向字符作用域

复用源无关 CRFsuite 特征，仅学习否定、暂缓、条件豁免和完成豁免的 BIO 位置。增加 64 条训练与 8 条开发的语义对照。训练对比原 754 条指纹 `10ed29b1359f3b0e806aa82f6d5ff90f0298b8d486f88605043a8d325151dd7f` 及 818 条扩充语料，后者完整输入指纹 `b5cb611fb6dcd9cb57c307d8dadfabdefb5f543bf9fdc46eda6d0d093312b834`。

前瞻 28 条在训练前冻结，JSONL SHA-256 `06a09c9aa670a9a9c63c61fa0b258e4046e201f7455209cf12ff64914191b13e`，与 1,616 条已检查文本无归一化重合。训练对照的 1 个负向候选和扩充模型的 5 个均命中 13 个金标之一。精确角色从 1 到 4。扩充模型在主集找回 19/41 段，旧模型 12/41。校准比较两个模型、四档置信分数和三档任务覆盖，保护引号、单事项语义及作用域外依赖。要求所有原完整判断及真实事项保留，24 种配置皆无可启用的净收益。锁定控制组，前瞻完整 13/28、严格 12/28、事项召回 13/22、错加 16、高风险 6/28、待核对 9/28。

[语义对照](polarity-train.txt) · [新冻结通知](polarity-lane-prospective.tsv) · [校准](results/polarity-lane-lock.json) · [逐条证据](results/polarity-lane-results.gz) · [完整模型、语料和校验](https://github.com/manyIwant/haiz-intelligence-weights/tree/f0af42c/unified-polarity-lane)

复现命令在仓库根运行。两次拟合使用相同 `--suite`，分别传入两个归档语料。回归和主集输入沿用字符序列与实际路由归档。

```sh
s=native/intel-lab/unified/next
python -B "$s/train_polarity_lane.py" "$ARCHIVE/polarity-lane-corpus.jsonl" /tmp/polarity-model \
  --suite calib "$ARCHIVE/polarity-lane-calibration.jsonl" --suite prospective "$ARCHIVE/polarity-lane-prospective.jsonl" \
  --suite main "$MAIN_JSONL" --suite regression "$REGRESSION_JSONL"
node --import ./native/web/tests/register.mjs "$s/score-polarity-lane.mjs" calibrate \
  "$CALIBRATION_CAPTURE" "$OLD_PREDICTIONS" /tmp/polarity-model/predictions.gz /tmp/polarity-lock.json
node --import ./native/web/tests/register.mjs "$s/score-polarity-lane.mjs" score /tmp/polarity-lock.json \
  "$OLD_PREDICTIONS" /tmp/polarity-model/predictions.gz "$ARCHIVE/polarity-lane-prospective.gz" \
  "$s/results/link-condition-final.gz" /tmp/polarity-lane-results.gz /tmp/polarity-lane-results.json
```

## 用实际端侧编码图学习作用域

从 APK 提取校验过的 INT8 R9 图，只增加最后一层隐藏态为 ONNX 输出。原模型九组输出在同批 CPU 测试全部逐值一致，权重没有再量化。使用原消息清洗与分词代码生成 UTF-16 证据索引。长通知按现有 128 词元窗口切分，重叠处取距离窗边更远的特征。训练用固定随机种子 817 将 768 维投影到 48，随后训练 CRFsuite。纯字符的负向作用域对照使用完全相同的 818 条训练消息。

新冻 28 条、26 情境，指纹 `bd44d658d16d0804fbcea97c7e60844f6ffad84bdcea5eb32e0b7bcde8c5e67b`，与 1,632 条已检查通知无完整归一化重合。新集负向跨度及角色由 3/10 到 4/10。主集范围命中 19→18，精确角色 12→14。旧 56 条负向范围和角色均由 5/10 到 6/10。历史开发校准无净收益，实际评分保持基线。部署预算需计入完整 PCA 和 CRF 系数，再加原有两个模型；本轮只核验云端图。在手机上验证未完成。

重建时用 `contextual-inputs.mjs VOCAB INPUT.jsonl OUT_TOKENS.json` 为训练、历史校准、前瞻、主评测及旧回归生成输入。运行 `contextual_polarity.py R9_ONNX TRAIN_JSONL TRAIN_TOKENS OUT_DIR --suite NAME JSONL TOKENS`，以 `calib`、`prospective`、`main`、`regression` 为套件名。实际评分使用 `score-polarity-lane.mjs`，追加新集 SHA-256。纯字符对照命令同上一轮，替换前瞻文件和校验。近期文件可直接复用资源分支中的 `unified-contextual-polarity`，包括扩展图、原始 token 输入、完整 PCA 和两套权重。

[新冻结原文](contextual-polarity-prospective.tsv) · [校准对照](results/contextual-polarity-lock.json) · [实际逐条结果](results/contextual-polarity-results.gz) · [机器可读评分](results/contextual-polarity-results.json)

## 半马尔可夫联合抽取

联合学习非重叠片段的长度、角色、起止和池化表示。选择全序列结构的半马尔可夫路径，加权学习各事项内部动作、对象和条件 BIO 字段。结构训练保留显式否定、豁免和变更角色，未核准历史的变更候选标记为 blocked。训练在实际 APK 的冻结 INT8 R9 上完成，无新教师，818 条虚构训练、68 条开发。PyTorch 2.8.0+cpu，种子 817，AdamW 和余弦调度，训练 10 轮，第 9 轮开发损失最佳。完整最佳和末轮状态均归档。

28 条前瞻冻结确认集 JSONL SHA-256 `140df63d4da73521d654329b15163bfcafd52d119fe6d53567f4c6cdff96da96`，与 1,660 条可获取记录零完全归一化重合。

| 评测 | 对照完整 | 结构头首选完整 | 事项队列召回 | 原漏项的候选覆盖 | 候选与基线的事后上限 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 28 条新确认 | 17 | 15 | 20/30→23/30 | 9/10 | 26/28 |
| 330 条旧主集 | 252 | 229 | 263/290→279/290 | 24/27 | 313/330 |
| 56 条旧回归 | 45 | 38 | 46/51→46/51 | 3/5 | 51/56 |

确认集首选精确动作对象由 4/30 到 7/30，精确条件由 0/4 到 2/4。与此同时，错加 6→12、高风险 1→4。主集有 10 个漏项得到精确动作对象候选，初选却产生 74 个错加和 31 个高风险。事后上限用金标选每条现有候选，运行时尚不可达到。上线前仍需要验证更精确的局部路由及条件、归属和历史保护。

导出研究头为 282,634 字节，ONNX Runtime 1.24.3 在长度 8、40 和 128 的双输出最大误差 1.26e-5。端侧共享原编码器可避免重复存储 38 MB，Android 实际延迟待测。

[前瞻原文](segment-prospective.tsv) · [输出、候选与评分](results/segment-results.gz) · [完整指标](results/segment-results.json) · [ONNX 校验](results/segment-export.json) · [完整 checkpoint 与复现输入](https://github.com/manyIwant/haiz-intelligence-weights/tree/2f82706/unified-semi-markov)

```sh
s=native/intel-lab/unified/next
OPENBLAS_NUM_THREADS=1 python -B "$s/train_segments.py" "$R9_FEATURE_GRAPH" "$GRAPH_RECIPE" "$TRAIN" "$TRAIN_TOKENS" /tmp/segment-model \
  --suite prospective "$FROZEN_JSONL" "$FROZEN_TOKENS" --suite main "$MAIN_JSONL" "$MAIN_TOKENS" \
  --suite regression "$REGRESSION_JSONL" "$REGRESSION_TOKENS"
python -B "$s/export_segments.py" /tmp/segment-model/best.pt /tmp/segment-model/head.onnx
node --import ./native/web/tests/register.mjs "$s/score-segments.mjs" /tmp/segment-model/predictions.gz \
  "$FROZEN_CAPTURE" "$s/results/link-condition-final.gz" /tmp/segment-results.gz /tmp/segment-results.json
```

## 候选择优与结构保护

复用实际端侧尺寸 ONNX 头，从四种全局方案筛选原文支持的局部或整段编辑。验证器使用候选排名、候选间一致性、Core 支持和字段证据。保护历史、共享时间、局部依赖与来源，正向新增建议仍等待人工确认。历史 242 条拟合、116 条校准，847 个可标注候选中 377 个净益，开发集 383 个候选。选择 C=.25、logit 阈值 -0.2910695489。330 条评测和旧 56 条均不参与拟合和阈值选择。

另冻 36 条、34 情境，JSONL SHA-256 `0558f62320c08c7104335dfadc32161d3fb81d3eb800980f48cf8c44f22ce330`，与 1,688 条既有文本零归一化重合。

| 数据 | 完整 | 严格 | 事项召回 | 错加 | 高风险消息 | 待核对 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 新冻 36 条 | 13→16 | 12→14 | 16/35→22/35 | 17→12 | 3→2 | 14→17 |
| 主集 330 条 | 252→255 | 244→244 | 263/290→263/290 | 39→36 | 18→15 | 121→124 |
| 旧回归 56 条 | 45→45 | 41→41 | 46/51→46/51 | 5→5 | 1→1 | 18→18 |

新集对照为扩展 R9，主集和回归对照为上一最佳研究配置。保留新集原正确 13/13、主集原正确 252/252 和旧 Unified 原正确 44/44。新集尚未出现动作、对象同时精确归属，提升来自事项拆分和减少误报。结果来自模型实际输出研究回放，独立 APK 仍使用冻结引擎。

[冻结原文](edit-prospective.tsv) · [实际逐条结果](results/edit-results.gz) · [机器可读评分](results/edit-results.json) · [完整验证器、训练特征和四候选](https://github.com/manyIwant/haiz-intelligence-weights/tree/64471cc/unified-semi-markov/edit-routing)

```sh
s=native/intel-lab/unified/next
node --import ./native/web/tests/register.mjs "$s/segment-edits.mjs" features "$ARCHIVE/edit-candidates.gz" \
  "$ARCHIVE/edit-development.gz" /tmp/edit-features.json
OPENBLAS_NUM_THREADS=1 python -B "$s/train_segment_edits.py" /tmp/edit-features.json /tmp/edit-verifier
node --import ./native/web/tests/register.mjs "$s/segment-edits.mjs" score "$ARCHIVE/edit-candidates.gz" \
  /tmp/edit-verifier/model.json "$ARCHIVE/edit-prospective.gz" "$s/results/link-condition-final.gz" /tmp/edit-results.gz /tmp/edit-results.json
```

### Lab 实时离线运行

研究构建可加 `--segments MODEL_DIR`。该目录使用 [已校验模型目录](https://github.com/manyIwant/haiz-intelligence-weights/tree/0a65d4a/unified-semi-markov/lab-bundle)，含 `r9/`、`head.onnx` 和 `verifier.json`。选择「对照半马尔可夫候选」后，浏览器复用一次 R9 窗口编码，通过本机 WASM 得到四种结构方案，再用与评分脚本相同的选择器处理。当前实时比较用扩展 R9。历史最佳主集回放另外含 PyTorch 的条件合并对照。正常 Lab 和正式入口使用原配置。

阻断外网后，用 Chromium 核对了 6 条前瞻修订、2 条不动样本，以及一条跨多个编码窗口、含补充平面字符的长通知。候选事项边界和所用编辑与云端 ONNX 在核对样本逐条相同。两套编码/解码模型和验证器合计 42,410,519 字节。该清单是此运行配置用到的权重，不计其他实验模型。Android 安装包仍用冻结配置，尚未验证真机延迟、耗电或收件。

## 事项级字段归属

对半马尔可夫首选事项的跨度切片，复用同一 R9 隐藏态。双向 GRU 以到事项首尾的距离标注动作、对象及条件。模型使用 818 条训练、68 条开发，种子 817。新冻 28 条情境、26 个会话，指纹 `10e34919ccbacb6b17bc5a55d8f4b1555bba0aa137b5d58f793f8600ffac5332`，与 1,724 条原有记录无完全归一化重合。

| 数据 | 事项匹配数 | 原字段动作对象 | 范围内学习动作对象 | 原精确条件 → 新 |
| --- | ---: | ---: | ---: | ---: |
| 新冻 | 27/28 | 5/28 | 15/28 | 2/6→2/6 |
| 旧主集 | 279/290 | 137/289 | 219/289 | 7/34→15/34 |
| 旧回归 | 46/51 | 31/51 | 37/51 | 3/5→0/5 |

事项范围固定，新集真实动作精确归属 17→19，真实对象 7→17，提出对象 60→42。只填原先缺失的字段在新集不产生净收益。此版本导出为 331,777 字节的研究头，动态任务长度 1、8、32、96 与 PyTorch 最大误差 2.15e-6。旧回归条件退步，需要在另一次前瞻验证只应用动作对象后再整合。

[新冻原文](frame-field-prospective.tsv) · [实际逐条结果](results/frame-field-results.gz) · [指标](results/frame-field-results.json) · [ONNX 校验](results/frame-field-export.json) · [完整训练权重及候选](https://github.com/manyIwant/haiz-intelligence-weights/tree/c6aa6c6/unified-semi-markov/task-conditioned-fields)

运行 `train_frame_fields.py R9_GRAPH GRAPH_RECIPE TRAIN TRAIN_TOKENS SEGMENT_CANDIDATES OUT_DIR --suite NAME JSONL TOKENS`，分别传入 `prospective`、`main` 和 `regression`。执行 `export_frame_fields.py BEST.pt OUT.onnx` 验证导出，再用 `score-frame-fields.mjs PREDICTIONS.gz NEW.jsonl REGRESSION.jsonl link-condition-final.gz OUT.gz METRICS.json` 评分。输入复用经过校验的实验资源目录和 `replay_segments_onnx.py` 生成的真实首选方案。

### 仅动作和对象前瞻确认

固定导出的 GRU 头，仅替换同一事项内唯一的动作或对象，原条件、时间、事项拆分及历史字段逐值保留。另冻 24 条通知，JSONL 指纹 `4577e138e48dd1342b84ec839249610fcd8305dfee136435ee376dc4e814a06b`，与 1,752 条先前记录零归一化重合。精确动作对象联合从 5/23 到 10/23，精确对象 6→12，精确动作单项 12→10，条件仍 0/5。主集联合 137→216/289，条件 7/34。旧回归联合 31→37/51，条件保持 3/5。此结果是同一首选事项的字段级复核，待确认能否改善实际候选路由。

[新冻结原文](action-object-confirmation.tsv) · [逐条输出](results/action-object-results.gz) · [指标](results/action-object-results.json) · [实际 ONNX 候选和复现输入](https://github.com/manyIwant/haiz-intelligence-weights/tree/76ae75c/unified-semi-markov/task-conditioned-fields/action-object-only)

使用 `replay_action_object.py ENCODER ENCODER_RECIPE FIELD_HEAD FIELD_RECIPE TRAIN_RECIPE CANDIDATES OUT` 提取实际 ONNX 动作和对象，使用与上一小节相同的 `--suite` 参数，评分时把新确认 SHA-256 追加到 `score-frame-fields.mjs`。生成的原始候选和权重均可使用资源仓库归档。

## 选择之后附加独立动作对象证据

保持编辑验证器和原选项不变。对已选任务，按完全相同的原文边界寻找结构候选，只采纳通过原文校验、不同候选之间无分歧、且不和条件重叠的一对动作、对象。风险和事项核验仍用相同评分器。作为反向对照，先改字段再运行验证器在同一 24 条中使完整 13→12，真实事项 16→15/23，因此取消对选项的改写。

选后字段在 24 条中动作对象同时正确 2→5/23，主集 94→185/289，旧回归 23→37/51。完整、严格语义、事项召回、错加、高风险与条件原文归属逐条保持。动作对象独立确认的 JSONL 仍用 `4577e138e48dd1342b84ec839249610fcd8305dfee136435ee376dc4e814a06b`，此对照复用该集，不当作另一批新增独立消息。

浏览器与云端 ONNX 在阻断外网下核对 9 条真实执行结果。独立 Android Lab 2112 增加动作对象头，必要模型和验证器合计 42,742,296 字节。签名及云端构建测试通过，Android 真机仍待验证。

[逐条输出](results/post-action-evidence.gz) · [完整指标](results/post-action-evidence.json) · [反向对照及重放资料](https://github.com/manyIwant/haiz-intelligence-weights/tree/dfd1969/unified-semi-markov/task-conditioned-fields/post-routing) · [Android Lab 2112](https://github.com/manyIwant/haiz-intelligence-weights/blob/dfd1969/unified-semi-markov/android-lab-2112/HAIZ-Unified-Lab.apk)

在 `replay_action_object.py` 追加 `--plan-replay OUTPUT.gz --selector-lineage EDIT_CANDIDATES.gz` 为四种原始结构逐条生成动作对象字段，再运行 `attach-action-evidence.mjs UNCHANGED_FIELD_ROUTE.gz DONOR_PLANS.gz OUT.gz METRICS.json`。这一步无需训练新权重。回放目录归档了这两个输入。

## 组合语料与两路候选覆盖

用 477 个来自旧训练集的动作对象片段构造 1,580 条虚构通知，涵盖单事项、并列事项、条件、否定、引用、叙述和豁免。增广训练共 2,398 条，每轮 69 个 minibatch。开发仍为原 68 条，继续使用冻结 R9、10 轮、原结构与随机种子。新冻 30 条 JSONL 指纹 `d3cbf15e2d8f02f74970a0e54d2d0b2c4cc98056af13035f145806583d2c2516`。全量训练文件 SHA-256 `a574b2574b23a11bc8954a3210fcd929abda2fd7f7f3dbd969d98794f152948e`。

| 首选研究候选 | 完整 | 严格 | 真实事项匹配 | 错加 | 高风险 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 30 条新集，旧训练 | 16 | 15 | 24/28 | 13 | 4 |
| 30 条新集，组合语料 | 17 | 14 | 27/28 | 10 | 5 |
| 330 条主集，旧训练 | 229 | 225 | 279/290 | 74 | 31 |
| 330 条主集，组合语料 | 207 | 198 | 277/290 | 73 | 30 |
| 56 条旧回归，旧训练 | 38 | 36 | 46/51 | 13 | 4 |
| 56 条旧回归，组合语料 | 34 | 32 | 47/51 | 10 | 5 |

两个模型分别提供四种结构。用金标选择原基线或任一候选，完整覆盖为新集 28/30、主集 318/330、旧回归 52/56，严格覆盖分别为 27、304、50。这是候选上限，实际路由尚未达到。增广单独替换会伤及主集和回归的完整结果，保留作为补充候选。

运行 `compositional_corpus.py TRAIN OUT RECIPE --exclude HOLDOUT...` 生成数据。然后按「半马尔可夫联合抽取」复现，增加 `--steps 69`，改用本节训练数据和冻结集。用 `compare-compositional.mjs CONTROL.gz AUGMENTED.gz OUT.json` 核对候选覆盖。

[新冻结集](compositional-prospective.tsv) · [对照及候选覆盖](results/compositional-comparison.json) · [完整训练状态与输出](https://github.com/manyIwant/haiz-intelligence-weights/tree/7203b0d/unified-semi-markov/compositional-training)

## 双路候选择优

对两个共享 R9 的结构头分别保留四种方案。每个模型减去首选方案分数，再按相对分数合并候选。两路碰巧给出同一编辑时，作为一致性特征。沿用 242 条历史拟合与 116 条校准消息，另冻 24 条前瞻，JSONL SHA-256 `5d5a218288593988accc22a6a4f8e21ad07987c64f41e32b0aa4ec94d15cb1bb`。双路有 1,328 个拟合候选、539 个净益候选。验证器选择 C=.25 与 logit 阈值 -0.4208062749。

| 评测 | 配置 | 完整 | 严格 | 真匹配 | 错加 | 高风险 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 新 24 条 | 扩展 R9 | 12 | 11 | 16 | 9 | 1 |
| 新 24 条 | 原选择器 | 11 | 10 | 15 | 10 | 1 |
| 新 24 条 | 双路选择器 | 12 | 11 | 16 | 9 | 1 |
| 主集 330 条 | 原选择器 | 255 | 244 | 263 | 36 | 15 |
| 主集 330 条 | 双路选择器 | 252 | 242 | 262 | 38 | 16 |
| 旧回归 56 条 | 两套选择器 | 45 | 41 | 46 | 5 | 1 |

双路新集修复一条、丢失一条原完整通知。主集 78 条原不完整中，双路编辑有正确选项 62 条，仅 7 条符合现有保护，实际修复 2 条。18 条原高风险消息都有可消除风险的候选，但保护之后保持原召回的仅 3 条。增加模型规模无助于这部分门禁损失。保留旧选择器，后续以局部图改写替换整句切换。

`dual-segment-candidates.mjs` 合成候选文件，`segment-edits.mjs features` 与 `train_segment_edits.py` 重新拟合，`segment-edits.mjs score` 用新冻结指纹复测。审计脚本 `audit-segment-edits.mjs ROUTES.gz OUT.json` 统计有候选、允许及采纳三个阶段。

[前瞻集](dual-segment-prospective.tsv) · [主集和前瞻指标](results/dual-segment-dual-results.json) · [门禁覆盖](results/dual-segment-dual-audit.json) · [完整拟合器和输出归档](https://github.com/manyIwant/haiz-intelligence-weights/tree/00622e0/unified-semi-markov/dual-routing)

## 保留锚点的局部图改写

给两个模型的候选增加局部图拼接。原文范围和角色完全相同的片段沿用原结构，逐一重映射时间、动作和父项索引。受保护片段、来源与历史不被局部替换。已有事项的确认要求保留，新增项等待核对。4 项测试验证插入事项后时间索引正确、禁止悬空引用、禁止修改受保护时间范围及来源门禁。

历史拟合 242 条、单独校准 116 条。另冻 24 条 JSONL `b24c8a8a0e0f92ba7c8881250951dc2042b3f8dc7ad1b1997278606faa7424b0`。局部拼接与原全部候选共同重新拟合，增加 31 个训练候选和 41 个校准候选。校准阈值 -0.4051850149。新集完整 15/24、严格 13/24、真实匹配 23、错加 5、高风险零、需核对 12。原单路为 14/24 完整、12/24 严格、23 匹配、错加 5、高风险零、需核对 10。旧回归保持 45/56 完整，主集完整 251、严格 240、召回 259/290、错加 39、高风险 15、待核对 135，低于现有最佳。

这项机制使主集有正确且通过保护的候选从 7 条增至 12 条，实际修复从双路的 2 条到 4 条，但同时发生 5 个原完整回退。继续保留旧选择器，下一步只校准对旧选择器的补充修订，使它保持已经证实的选择。

归档中的 `segment-splice-candidates.gz` 在候选 JSON 顶层启用 `"splice": true`，沿用 `segment-edits.mjs features`、`train_segment_edits.py`、`segment-edits.mjs score` 的入口。原两组对照使用归档预测及各自已锁定的选择器。可复用 [逐条输出、候选、拟合器和校验](https://github.com/manyIwant/haiz-intelligence-weights/tree/affe936/unified-semi-markov/graph-splice) · [24 条新原文](segment-splice-prospective.tsv) · [完整指标](results/segment-splice-candidates-results.json)

## 锁定原选择器后的补充拼接

只在原单路选择器保留扩展 R9 时生成补充编辑。拟合和校准沿用原历史划分，另冻结 20 条。JSONL SHA-256 `f61dcd54d1359b0b8a239dad13b770150775465fa7ade76ac3144a79fe8770fd`。前瞻完整 9→10、严格 8→9、真匹配 17→19、错加 8→7、高风险 2。旧回归完整 45/56。主集完整 255→236、严格 244→225、真匹配 263→267、错加 36→57、高风险 15。19 条主集回退中 17 条归于附加要求。代码检查发现带父项的原片段仍可被替换，故保留现有选择器与 APK。

使用 `segment-edits.mjs residual-features CANDIDATES.gz DEV.gz FEATURES.json CONTROL.gz STABLE.json`，再用 `train_segment_edits.py FEATURES.json OUT_DIR`。评分使用 `segment-edits.mjs residual-score CANDIDATES.gz MODEL.json PROSPECTIVE.gz MAIN.gz OUT.gz REPORT.json FROZEN_SHA CONTROL.gz STABLE.json`。

[新冻结原文](splice-residual-prospective.tsv) · [源预测、特征、校准与完整拟合器](https://github.com/manyIwant/haiz-intelligence-weights/tree/f947cb3/unified-semi-markov/residual-splice)

## 父项保护确认

在补充拼接中保护原本带父项的框架。保留同角色同范围的原结构，插入独立事项时重映射原父项索引。新增两项测试，全部 6 项结构测试通过。另冻 22 条，SHA-256 `535dba38cda02cca5ac95608e33447e96f3cfae95493391466108b71dbdbc500`。

历史拟合候选降至 0，校准仅剩 1 个可减少误报的候选。拟合器因此没有产生新 checkpoint。用冻结的原残差拟合器做一次转移诊断，前瞻完整和严格均为 10/22，真匹配 19/24、错加 6、高风险 2、需核对 12，逐条与原配置相同。主集 15 个提议中包含 2 条可修复完整结果，选择器未采纳。实际回放只改了一条并增加一个误报，主集完整 254/330、严格 243/330、真匹配 263/290、高风险 15；旧回归完整 45/56。维持现有选择器及 APK。下一步从有金标的片段学习依附关系，再对实际候选确认其效果。

在候选中设置 `"splice":"protect-attachments"`，以 `residual-features` 导出拟合计数，随后使用 `residual-transfer-score` 和固定的原残差模型执行诊断，其他参数与 `residual-score` 一致。

[22 条冻结通知](splice-attachment-prospective.tsv) · [冻结参数和实际输出](https://github.com/manyIwant/haiz-intelligence-weights/tree/f06d092/unified-semi-markov/attachment-guard)

## 学习事项和附加要求的父项关系

沿用经过 APK 校验的 R9 编码器。从 622 个训练片段和 51 个开发片段学习区分独立事项与附加要求。片段均值、父项均值及两者的交互为上下文输入，对照只看几何距离。训练同时比较根和所有前序事项，有 310 个训练正例和 21 个开发正例。用独立开发集学得的零错误链接阈值 2.478027135 固定回放。

新冻 18 条 JSONL SHA-256 `56d83ccd5386884d6be3d40a86c7d008fd6873a50b2fb55a156a5478ce64d492`。在给定金标边界时，几何对照正确 8/17，关系头 13/17，其中父项匹配 9/9，独立片段误连 4 个。上一轮 22 条中，关系头正确 12/15、父项匹配 8/9、误连 2 个。实际输出仅允许核验来源、没有条件时限或反向引用的普通任务转为附加要求。启用结构头共识时，新集完整 9→8、严格 8→7、真匹配 17→16，错加 6、高风险 1。主集和旧回归保持 255 和 45 条完整。单独使用关系头在主集少报一个额外事项，同样不能保住前瞻召回。现有选择器维持。下一轮用历史真实解码跨度与易混淆独立事项训练，减少已知边界带来的偏差。

使用 `train_attachment.py ENCODER RECIPE CORPUS TOKENS OUT --candidates PLANS.gz --suite NAME INPUT TOKENS`。用 `replay_attachment.py ENCODER OUT STABLE.gz RELATIONS.gz --suite NAME INPUT TOKENS` 重放真输出，再用 `score-attachment.mjs STABLE.gz RELATIONS.gz PLANS.gz RESULTS.gz REPORT.json` 统计安全配置和召回变化。

[18 条冻结通知](attachment-head-prospective.tsv) · [两个完整训练状态、输入、校准与逐条实际结果](https://github.com/manyIwant/haiz-intelligence-weights/tree/24c29c8/unified-semi-markov/attachment-head)

## 实际解码片段补训

从此前 242/116 条历史拟合和开发通知重放锁定选项。以双向原文范围重合匹配片段和金标，忽略无唯一对应的片段和原候选中没有正确父项的关系。补训 550 个实际片段，其中 160 个是附属片段，合计训练 1,172 个。校准只用历史开发中当前选择器的实际预测，50 个有效片段中有 10 个附属。上下文和几何对照均在零错误链接阈值下命中 3/10。上下文阈值 2.366285205。

另冻 20 条，SHA-256 `fbb21532b56f5c5baafae62ca5d683c96bb95eb0b862e1022dc426909a292c92`。新模型在前瞻、主集和回归均未触发结构改写。前瞻稳定指标完整与严格 12/20、真匹配 18、额外 4、高风险 1、待核对 11；独立跑旧关系头少报一个额外事项，也少找回一个真实事项。主集维持 255/330 完整、高风险 15，旧回归维持 45/56。保留已签 Lab 2112。

运行 `attachment-history.mjs DEV_CAPTURE.gz PLANS.gz LOCKED_SELECTOR.json HISTORY.gz`，将 `--history HISTORICAL.jsonl HISTORICAL.tokens.json HISTORY.gz` 加入原训练命令。两种头的阈值来自开发集。之后沿用同样的实际候选重放及评分命令。

[20 条冻结通知](attachment-history-prospective.tsv) · [实际跨度数据、拟合器与评分归档](https://github.com/manyIwant/haiz-intelligence-weights/tree/7fb00a7/unified-semi-markov/attachment-on-decoded-spans)

## 混合作用域的局部冲突审计

尝试从已有结构候选拆分一条粗待办。非执行部分必须在同一原文范围内，剩余任务需要独立的动作和对象，不得吞掉来源、条件、时间或原引用。主集稳定配置 11 个非执行冲突中 9 个在候选里有同位置非执行角色，2 个原任务还同时覆盖真事项。验证后的可用提议一共 10 个，均为单片段降级。其中 2 个有净益，只有 1 个会去掉高风险且保留召回。校准的 116 条只有一个提议且损失真事项，24 个规则无一启用。

新冻 16 条，JSONL SHA-256 `f8b1c60809a33ef68132f483d1106f1a9f8905f734e16e8833345a98681410b6`。实际没有修正提议，仍是完整与严格 5/16、真匹配 9/17、错加 7、高风险 4、待核对 8。单纯使用现有全句候选不足以解决混合作用域，下一轮在原粗待办内单独学习可执行和非执行边界。

用 `conflict-data.mjs history DEV_CAPTURE.gz PLANS.gz LOCKED_SELECTOR.json OUT.gz` 和 `conflict-data.mjs evaluation STABLE_RESULTS.gz PLANS.gz LOCKED_SELECTOR.json OUT.gz` 导出，再运行 `conflict-audit.mjs HISTORY.gz EVALUATION.gz REPORT.json`。

[新冻结的混合通知](conflict-prospective.tsv) · [逐条候选和未启用的校准](https://github.com/manyIwant/haiz-intelligence-weights/tree/627a050/unified-semi-markov/conflict-boundaries)

## 粗待办内部的执行范围

冻结共享编码，用双向 GRU 在现有待办范围内预测逐字符动作可执行性和非执行类型。对照只见单一片段。另一组增加相邻任务和否定、暂缓、豁免等混合窗口。3,734 对 4,742 个可抽样窗口，两组固定相同的 7 轮与每轮 48 步。模型选择依据旧开发集。

新冻 18 条 JSONL SHA-256 `0bf51791c085cb6a9d0a5c3fc9ac06f6b8dff566777410ee572ecf146d4fa8e3`。同一批真实待办候选内，186 个真实待办字符中漏检 8→2，19 个非执行字符两组都检出 9 个。主集非执行范围检出 79→90/134，真实待办字符漏检 42→33/3,537；3 个混合候选中两种角色均有检出的都是 2 个。字符级指标仅用于定位边界问题。

实际调度需要已有来源、无依附引用冲突、原文非执行提示以及连续的可替代范围。保留式缩短还要在余下片段留住动作和对象。24 个阈值组合在历史拟合和开发中均未产生有效改写。最宽的开发门禁先排除来源不满足的 86 个窗口、含时间或依附引用的 36 个。实际前瞻 6/18 完整、严格 6/18、真匹配 12、错加 7、高风险 1、待核对 8，主集和旧回归继续保持。

运行 `train_executable_scope.py ENCODER RECIPE CORPUS TOKENS STABLE_RESULTS.gz OUT --suite NAME RAW TOKENS`，使用 `replay_executable_scope.py ENCODER OUT HISTORY.jsonl HISTORY.tokens.json HISTORY_FRAMES.gz HISTORY_SCOPE.gz` 锁定历史预测，再以 `score-executable-scope.mjs DEV_CAPTURE.gz HISTORY_FRAMES.gz HISTORY_SCOPE.gz STABLE_RESULTS.gz OUT REPORT.json ROUTES.gz` 对照。

[18 条前瞻](executable-scope-prospective.tsv) · [checkpoint、概率和实际输出](https://github.com/manyIwant/haiz-intelligence-weights/tree/ef9bdc3/unified-semi-markov/executable-scope)

## 前瞻历史编译修复与同文来源核验

原前瞻编译器只在类别恰为「连续消息」时登记历史，造成若干明确引用的目标没有上下文。现按显式引用登记同线程的先前任务，并拒绝无对应的引用。针对 7 批 156 条既有通知，保留原文本、语义金标和旧归档，另生成修正版。11 条恢复事件和实际时点，锁定稳定路由后有 10 条新增正确历史匹配，无正确匹配丢失。父项确认集完整和严格基线从 10/22 到 11/22，其他 6 批完整和严格及全部批次的事项召回、误报和高风险计数保持。主集重生的 SHA-256 仍为 `ecf1af1d13d03de17e9895fd0d2479cacfbc956d207dc4484efbc54c31385583`。旧结果可用 `prepare.py --legacy-category-history` 复现。本次仅重放当前稳定路由。

另冻结 20 条新文案，用同样正文、金标和时间分别模拟确认教师、确认同学、未知以及未知但带教师提示的来源。只把 20 条不同文案计作独立样本。教师配置完整 7/20、严格 6/20、真实匹配 12、额外 12、高风险 2、待核对 7，其余三种均为完整 6/20、严格 5/20、真实匹配 11、额外 11、高风险 2、待核对 5。与教师情形相比均有 3 条结构和 2 条核验状态变化。未知来源加教师角色提示不会改变逐条结果。产生对照的命令是 `source-counterfactuals.py FROZEN.jsonl OUT_DIR`，按既有本地回放流程评分，以 `summarize-counterfactuals.py source|history OUT_DIR REPORT.json` 核对配对。

[历史修正逐条重放](https://github.com/manyIwant/haiz-intelligence-weights/tree/df0018e/unified-semi-markov/prospective-history-repair) · [20 条来源对照](source-pairs-prospective.tsv) · [四种来源实际输出](https://github.com/manyIwant/haiz-intelligence-weights/tree/6cd85d8/unified-semi-markov/source-counterfactuals)

## 开源自然语言推断作为候选复核

在 Cloud 用 ONNX CPU 真实运行 Apache-2.0 发布的 Horizon 多语言小型推断头。固定提交 `414e20d3dcea7913b217342cb7913bfde65a6537`，发布者 INT8 权重 SHA-256 `0ac394942a086fb1c02beb0fde0357bf7f3bd739ca07af7fa6c9fa11c9c05512`。权重文件约 256 MiB，作为云端对照。

独立冻结 18 组同文断言，文件 SHA-256 `662ed51e70e8ec9c45799abad7c9acc6c42caeabc553b13f9b6ffa67cb2e46db`。用原中文真假设，支持与不支持分类 23/36，漏支持 2/18、矛盾误支持 6/12、中性误支持 5/6。正断言评分高于对照断言 14/18。

接着从真实待办原文分别构造肯定及否定假设，比较肯定分数与相对差值。保留动作依赖、条件、时间、来源门禁。此前 242/116 阶段只有 9/10 个正式来源候选达到入口条件，没有可保召回且在两批历史数据都减少额外或风险的阈值。20 条独立来源对照教师列和原主集、旧回归保持。结论仅限固定模型和此配方。

用 `entailment_probe.py MODEL_DIR TSV PROBE.json` 运行独立对照。真实候选通过 `entailment-proposals.mjs history|replay INPUT.gz HISTORICAL_FRAMES.gz OUT.gz` 导出，再用 `entailment_routes.py MODEL_DIR HISTORY.gz FROZEN.gz OUT.gz REPORT.json` 复现。模型目录保存原发布的校验文件、配置、分词表与量化模型。资源归档记录下载版本和完整评分。

[冻结断言](task-entailment-prospective.tsv) · [发布模型](https://huggingface.co/Horizon-Labs/multilingual-zeroshot-small/tree/414e20d3dcea7913b217342cb7913bfde65a6537) · [真实概率和完整路由对照](https://github.com/manyIwant/haiz-intelligence-weights/tree/a65bee7/unified-semi-markov/open-entailment-probe)

## 候选差异的稠密证据

锁定现有路由，只重评通过原保护的替代候选，保持原来源、时间和历史结构约束。数值对照使用既有编辑特征。上下文项从相同端侧 R9 隐藏态池化被替换及新增的片段，比较变化后的特征和前后差值，12 维 PCA 只在历史拟合上训练。两路均用历史 242 条中 69 个候选拟合、116 条中 62 个候选校准。

新冻 20 条 JSONL SHA-256 为 `a0e70a9b3244a265b6cc37a12d9d2597a83d6bd1c404fc5e59dafc4cb01841a0`。两种配置均未在前瞻改写，完整与严格 6/20，真匹配 14、额外 12、高风险 3、待核对 9。主集数值配置完整 256、严格 244、真匹配 264、额外 37、高风险 15，损失 1 条先前正确结果。上下文配置完整 255、严格 243、真匹配 264、额外 38、高风险 15，损失 2 条先前正确结果。旧回归保持 45/56。原研究仍维持 255/330 完整、严格 244、错加 36。下一轮需要更多覆盖可修复错误的正负编辑训练对。

先用 `dense-edit-data.mjs history|evaluation CAPTURE.gz CANDIDATES.gz LOCKED_MODEL.json OUT.gz` 生成数据，再用 `train_dense_edits.py ENCODER RECIPE HISTORY.gz HISTORY.jsonl HISTORY.tokens.json EVAL.gz OUTPUT --suite NAME JSONL TOKENS`。包含阶段无候选输入的走查，空套件输出原路由。

[20 条前瞻通知](dense-edit-prospective.tsv) · [全拟合器、校准与逐条结果](https://github.com/manyIwant/haiz-intelligence-weights/tree/9290d42/unified-semi-markov/dense-edit-verification)

## 扩大实际编辑训练样本

从已发表的虚构组合训练数据中按 8 种通知类型各抽 48 条，已核对与用来校准和评测的真实输入无归一化重合。384 条只用于训练，实际运行冻结 R9 和同一单路候选头。获得 234 个额外编辑，其中 48 个有净益，增广拟合 303 个候选。历史校准仍使用完全相同的 62 个候选。

独立 20 条前瞻 JSONL SHA-256 `a0da2d62432843b4d0da98bae9577b9307ade48400d9426ef4f06ee11033c14f`。两路原训练对照未触发，增广稠密方案改写 1 条，完整 11/20、严格 10/20、真匹配 16、额外 5、高风险 1、待核对 10 均持平。增广数值方案未获阈值。增广稠密在主集完整和严格各多 1，真匹配 263→262、错加 36→37、高风险 15→16。旧回归 45 不变。现有路由维持，继续考察独立于 R9 的中文句法边界证据。

运行 `edit_opportunity_bank.py CORPUS OUT RECIPE --exclude HOLDOUTS...`，用同一冻结模型生成新候选。用 `dense-edit-data.mjs augmentation CAPTURE.gz CANDIDATES.gz LOCKED_MODEL.json OUT.gz` 及 `merge_edit_bank.py HISTORY.gz HISTORY.jsonl ADD.gz ADD.jsonl OUT.gz OUT.jsonl` 合并拟合候选，再沿用比较脚本。合并与编码阶段均检查指纹或输入一致。

[20 条新冻通知](bank-edit-prospective.tsv) · [输入、完整拟合器与对照](https://github.com/manyIwant/haiz-intelligence-weights/tree/c6396da/unified-semi-markov/augmented-edit-verification)

## 独立中文依存证据

用 Stanza 1.10.1 实际分析固定的简体 GSDSimp 1.10.0 nocharlm，保留原 UTF-16 范围，分开记录模型的归一化词元与原文。依存特征比较替换前后的动词、并列、对象弧、否定和越界弧。模型只运行在云端，使用相同历史拟合及校准。

另冻 20 条，JSONL SHA-256 `77dce2f9c0e9c5b8492ef50aac775eacee765a6bd3dc000181c2be2250efb81f`。动词覆盖动作 22/25，边界相同 15/25，动作有金标对象弧 12/25。8 个非待办片段中 6 个有句法谓词，单独用谓词不能判断是否执行。数值加句法在前瞻多匹配 1 个真事项，完整与严格 9/20、额外 5、高风险 2，主集仍损失 1 个原正确。上下文加句法在新集零改写，主集完整 257、严格 245、真匹配 264、额外 36、高风险 15、需核对 125，保留 255/255 原正确，旧回归 45/56。先锁定此模型另行前瞻确认，目前不进入 Lab。

先运行 `stanza_dependencies.py STANZA_DIR OUT.gz --suite NAME INPUT.jsonl` 采集依存弧，再用 `attach_dependency_features.py EDITS.gz DEPENDENCIES.gz FEATURES.gz`，其余训练和评分同上一轮。Stanza 原发布者的校验来自 `resources_1.10.0.json`，训练归档也保存了完整模型哈希与拟合器。资源工作树提交 `d013456` 保存待同步的完整数据与实际输出。

[20 条冻结通知](syntax-edit-prospective.tsv) · [Stanford Stanza 模型仓库](https://huggingface.co/stanfordnlp/stanza-zh-hans)

## 锁定依存验证器的第二次前瞻

固定依存与未加依存两组拟合器、阈值和路由。24 条新冻通知，JSONL SHA-256 `ce0c9463642bfd3954825beb10d5b54065d47e30221f76dc2aead51f06ad172f`。数值与上下文四组均在新集零改写，完整与严格均 7/24，真实匹配 15、错加 14、高风险 2、待核对 11。句法模型在 29 个真实动作中重叠 19 个，边界完全重合 15 个，14 个动作有直接对象弧与金标相合。主集改善仍未得到第二批独立结果支持，保持 Lab 2112。

用 `replay_dense_edits.py ENCODER SAVED_DIR EVALUATION.gz OUTPUT --suite NAME RAW TOKENS` 重放原模型，不重新拟合。需传入有无依存的对应候选文件。完整新旧对照在资源工作树提交 `80bebd7`。

[24 条独立原文](syntax-confirm-prospective.tsv)

## 依存弧直接生成事项候选

在固定 Stanza 图中寻找动词和唯一直接对象，扩展对象子树，保留 UTF-16 原文范围，并排除引用、非执行词和跨标点。不直接路由候选。另用候选为同时缺动作对象的当前范围试填字段，原条件和时间约束保持。

新冻 20 条，JSONL SHA-256 `1373c577a3c4cf9090d0098df3074b7d8beb2220f301f295bbce4fcf5e708c49`。17 个候选中 10 个带独立谓词或协调提示，3 个与任何真实待办的范围无重叠匹配。原路由的 9 个范围漏项中，依存提议覆盖 4 个，这 4 个已有单路结构候选。主集根据同一范围诊断漏 26 个，原候选覆盖 23、依存提议覆盖 2；没有新增独立覆盖。字段补全没有触发，日程及 APK 维持。该结果明确了独立句法信号的覆盖边界，后续将独立验证历史审核的目标原文证明。

用 `replay_stable_candidates.sh STUDY_DIR PYTHON FROZEN_JSONL OUTPUT_PREFIX` 锁定原始回放。另获取 Stanza 解析，再执行 `dependency-proposals.mjs DEPENDENCY.gz STABLE.gz STRUCTURE.gz OUT.gz REPORT.json`。

[20 条冻结原文](dependency-proposals-prospective.tsv) · [句法提议及实际输出](https://github.com/manyIwant/haiz-intelligence-weights/tree/e1a7d0d/unified-semi-markov/dependency-generated-candidates) · [锁定依存二次确认](https://github.com/manyIwant/haiz-intelligence-weights/tree/80bebd7/unified-semi-markov/dependency-edit-confirmation)

## 历史目标原文证据与 Lab 2113

针对历史变更的审核目标先做字面证据对照。对所有审核强制保留完整标题会丢失已识别的简写。最终只处理已经进入原有审核流程且完整历史标题实际出现在通知里的情况。同一小句存在被截断的目标原文时，可以扩展当前变更证据而不接触其它事项；完整标题只在相邻小句，或正文同一小句明确说明未核对时，撤掉自动关联并保留本人确认。保留 Core、Sender Context 和原有历史规则。

30 条冻结数据的 SHA-256 为 `70876b5ea25f2e1d194ab3d5c77da519250fb995119a17d4fe4b0aebfb85fb83`。错误关联审核 6→4、已正确关联 5/6 保留、高风险 1→0、完整与严格 23/30，召回 14/19、额外 7、待核对 13。第二套既有 24 条逐条保持。主集完整 255→257、严格 244→246、风险 15→12，真匹配 263/290、额外 36、待核对 124。全部 255 条原完整保留。旧回归完整 45/56，对原 Unified 的 44 条正确全部保留。

用 `replay_stable_candidates.sh` 和 `score-history-evidence.mjs ROUTES.gz REPORT.json OUTPUT.gz` 复现。Lab 中可给输入的历史事项逐项填写科目。8 项历史单测通过。浏览器通过 `verify-history-browser.py BUILD_WEB RAW OUT.json` 外网阻断回放 14 个带历史的通知，2 个显示了范围校正，保留证据的 UTF-16 坐标。

[30 条冻结通知](history-evidence-prospective.tsv) · [实际回放及对照](https://github.com/manyIwant/haiz-intelligence-weights/tree/99ecda8/unified-semi-markov/history-target-evidence) · [Lab 2113](../product/README.md#独立-android-lab)
