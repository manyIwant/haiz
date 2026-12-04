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

先冻结 20 个未见专项情境（指纹 `05a8f42204a8c663589ad697fbd68805be7088199ad47cd70d153422819322c3`），再运行同一个评分器。两版均完整 9/20，严格语义从 8 降到 7，高风险从 3 增至 4，待确认从 8 增至 14，条件待办完整匹配仍为 1/6。旧主评测回归完整 236/330、旧 56 条回归保留 43/44。进一步加强条件跨度监督没有改善最终的角色和作用域，尤其容易把非条件字段也推为条件。下一轮应验证事项级作用域和明确反例约束。保留此候选作诊断。[新专项逐条对照](results/scope-prospective.gz) · [主集回归](results/scope-regression.json)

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
