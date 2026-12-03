# HAIZ Intelligence · RBT3 持续训练

本轮研究分支基于 [草稿 PR #132 的冻结 checkpoint](https://github.com/manyIwant/haiz/pull/132)。训练从无损重建的 71 个张量继续。第 0 个优化步骤前，全部结构输出头和 Encoder 保留原有权重。R8 的校园领域教师和学生继承 Apache-2.0 的 HFL RBT3，来源见 [发布说明](../web/public/models/exp4-structure/NOTICE.txt)。

## 数据和实验

- 基础训练语料从 204 组扩至 277 组。条件专项训练单独追加 50 组，达到 327 组。新增组含前置和后置条件、多对象、复杂时间、豁免、附加要求、口语省略和带干扰对象的历史变更。新增通知全部虚构。
- 新开发集 12 组、36 条，新内部留出 62 组、186 条。同组标点变体均留在同一分区。基础版和扩充版的开发、留出记录逐字节相同。数据审计检查 WordPiece 边界可表达性和跨区字符二元组相似度。留出由同一研究作者编写，未引入外部独立作者或许可待确认的语料。
- 固定 seed 1847，每轮最多 36 批、每批至多 12 条，从打乱后的分桶批次抽取。每组最多 4–8 轮。比较末层、逐层、全参数解冻，常量或余弦学习率，以及不同结构损失。逐层组每轮解冻一层，第四轮包含 Embedding。分层学习率为末层 8e-6、以下逐层乘 .6，输出头 1e-4。
- 早停看开发集边界、角色、精确字段、条件、给定候选时的父节点、共享标签和历史配对，并加入旧角色与类型指标。最佳轮次在留出打分前确定。开发集只有 12 组，细小差异需要复验。旧任务回放包含 R5 分类、R6 去重后的边界。蒸馏使用冻结校园 RBT3 教师的旧角色和类型；边界使用有标注回放。
- “完整消息”沿用 R8 端到端评分器，严格版本额外要求全部字段与历史目标正确。条件作用域要求精确 Span 附在正确角色与对应事项上。动作–对象要求同一事项内全部标注动作和对象均精确命中。R8 和其他旧集保留冻结回归用途。

## 端到端结果

| 新内部留出 | 完整正确 | 任务 F1 | 多事项拆分 | 精确字段 | 条件 | 高风险 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 原始 R8 RBT3 | 16/186 | 53.1% | 26/138 | 237/1110 | 0/63 | 13 |
| 沿用旧训练语料，末层解冻 | 22/186 | 47.7% | 21/138 | 244/1110 | 0/63 | 16 |
| 扩充语料，末层解冻 | 26/186 | 54.6% | 29/138 | 271/1110 | 0/63 | 15 |
| 逐层解冻 | 26/186 | 49.7% | 29/138 | 257/1110 | 0/63 | 19 |
| 全参数微调 | **31/186** | 59.2% | 33/138 | **286/1110** | 0/63 | 20 |
| 末层解冻，关闭蒸馏 | 30/186 | 56.1% | 30/138 | 266/1110 | 0/63 | 17 |
| 末层解冻，关闭旧任务回放与蒸馏 | 26/186 | 52.7% | 29/138 | 255/1110 | 0/63 | 19 |
| 条件加权 | 21/186 | 50.1% | 24/138 | 247/1110 | 0/63 | 20 |
| 条件加权并新增 50 组 | 30/186 | **59.3%** | **37/138** | 247/1110 | **3/63** | 26 |

末层解冻的同策略语料对照，新增 73 组后完整正确从 22 到 26，事项 F1 从 47.7% 到 54.6%，历史目标从 10 到 16 条。条件扩充的 3 个精确命中来自 **同一独立语义组** 的三种写法。共享时间仍为 0/33；共享动作基线 0/36，全参数 1/36，条件扩充 4/36。无标点消息完整正确数分别为基线 4/62、全参数 8/62、条件扩充 4/62。历史目标分别为 6/24、13/24、9/24。全参数提高完整正确率约 8.1 个百分点，62 组配对重采样区间约为 +2.7 至 +14.5 个百分点，区间只描述这个内部留出的语义。全参数和条件扩充都出现更多高风险错误，新增模型保留为实验候选。

对已公开的 R8 留出做旧题回归时，原始 RBT3 为 78/160，方才两条路线均为 91/160。全参数复现的事项 F1 为 74.8%，条件扩充 73.9%，基线 72.7%。全参数的原有 208 对角色命中从 171 到 169，85 对类型从 63 到 67。回放和蒸馏消融的最佳 epoch 各自独立选出，单种子、较小开发集的结果不足以确定最佳蒸馏强度。

逐层解冻组第 3 轮最佳、第 5 轮早停；全参数第 6 轮最佳；条件扩充第 8 轮达上限，精确条件在分片验证为 6/12。条件加权组第 4 轮最佳、第 7 轮早停。全参数的逐通道 INT8 文件为 38,325,180 字节，开发结构和字段与 FP32 的决策一致率 97.0% 和 95.8%，条件扩充为 99.1% 和 98.8%。详见 [逐轮曲线](../intel-lab/rbt3-continual/artifacts/training-curves.png)、[完整留出指标](../intel-lab/rbt3-continual/artifacts/holdout-summary.json)和 [旧题回归](../intel-lab/rbt3-continual/artifacts/r8-regression-summary.json)。

## Oracle 诊断

固定 R8 RBT3，逐一替换选定分段、字段跨度、语义角色和关系，并做累积替换。单项替换使用预测分段的重叠几何定位。未完整覆盖字段的分段仍造成归属错误。关系替换只作用于角色匹配的事项，历史关系维持来源核验。最后一项额外提供正确相对时间证据。时间解析器无法落到具体日期时保留原文、时刻填空。Oracle 不参与训练和部署。

新留出全部 63 个条件跨度都能用现有 WordPiece 精确表示。R8 基线 0/63，正确边界仍 0/63，正确字段提高到 29/63，边界和字段一起替换提高到 60/63。这把优先级指向字段及其先后切分。动作–对象在基线只有 11/294，正确字段给 94/294，同时正确分段给 282/294。关系 Oracle 单独只把 16 条完整消息提高到 17 条，全部正确结构和关系提高到 162/186。共享时间在所有结构都正确时仍仅有 9/33。给出无法归一化的相对时间原文后达到 33/33、完整 186/186。最后这项是理论上限，用来显式区分时间解释与关系预测。

## 复现和保留

沿用 [R8 环境与数据复现步骤](INTELLIGENCE-EXP4-CONTINUATION.md)。使用 MPS 时训练和优化器在 MPS 上运行，导出使用 CPU。MLX 探针移植相同的 BERT 前向，已在 Linux CPU 验证与 PyTorch 的最大 logit 偏差约 0.0000095，并验证字段头一次梯度更新。M5 Metal 与 MPS 尚无实机数据。

```sh
R9=native/intel-lab/rbt3-continual
V=native/web/public/models/exp4-structure/rbt3/vocab.txt
node "$R9/data.mjs" "$R8_RECORDS" "$RUN_DIR/records.jsonl"
node "$R9/data.mjs" "$R8_RECORDS" "$RUN_DIR/expanded.jsonl" --condition-expansion
python "$R9/train.py" "$R8_RESTORED" "$RUN_DIR/records.jsonl" "$R6_RECORDS" "$R6_CURATED" \
  "$R5_CLAUSES" "$V" "$RBT3_TEACHER" "$RUN_DIR/full" \
  --strategy full --epochs 7 --steps 36 --layerwise --field-scale 1.35
python "$R9/export.py" "$RUN_DIR/full/best.pt" "$RUN_DIR/records.jsonl" "$V" "$RUN_DIR/deployed/full"
TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs "$R9/oracle.mjs" \
  "$RUN_DIR/records.jsonl" holdout "$RUN_DIR/oracle.json" native/web/public/models/exp4-structure/rbt3::oracle
python "$R9/mlx_probe.py" "$R8_RESTORED" --device gpu
```

每次训练保存 best.pt 和 last.pt。两者含完整 FP32 权重、Optimizer、Scheduler、Python 与 PyTorch RNG、配置和曲线。恢复同一次实验时，使用相同命令追加 --resume 和快照路径，并保留同轮较早的最佳快照。逐层解冻组从第 3 轮恢复到第 5 轮，71 个张量、Optimizer、Scheduler 和 RNG 全部逐值相同。仓库记录每次实验的 Tokenizer、数据散列、曲线、指标、导出元数据和权重来源。体积较大的完整快照和所有 ONNX 放在本任务的工作目录，其中包含训练输入和可校验的索引。

## Android 设备基准

原生测试运行在调试包的 Android instrumentation 中，使用 ONNX Runtime 1.24.3、CPU provider 和 1 或 2 个线程。包含 32、64、128 token 单窗和 4×64 的历史候选批次，输出加载时间、p50/p95、Android PSS 和节流状态。仅测原生推理。Cloud 没有可连接的 Android 手机，Linux x86_64 的同版 Java 运行时对照标为主机数据。

在相同权重上重新测试了只对选中 Embedding 行反量化的图。36 条开发消息的 logits 最大差异为 0，Linux 原生 ORT 单窗 p50 为 67.6→62.1 ms。JVM 也成功运行了重写图的单窗和四路批推理。原始图与重写图的 Java 时间采于不同主机负载，暂不用于计算相对加速。

在已安装 Android SDK 的环境中连接手机后，使用单独的 .intellab 调试包。

```sh
R9=native/intel-lab/rbt3-continual
MODEL=native/web/public/models/exp4-structure/rbt3/model.onnx
python "$R9/android_inputs.py" "${MODEL%/*}/vocab.txt" /tmp/haiz-ort-inputs.txt
HAIZ_INTEL_LAB=1 npm --prefix native run build
(cd native/android && HAIZ_INTEL_LAB=1 ./gradlew :app:installDebug :app:installDebugAndroidTest)
PKG=space.haiz.app.preview.intellab
adb shell run-as "$PKG" mkdir -p files
adb exec-in run-as "$PKG" sh -c 'cat > files/research-rbt3.onnx' < "$MODEL"
adb exec-in run-as "$PKG" sh -c 'cat > files/research-rbt3-inputs.txt' < /tmp/haiz-ort-inputs.txt
adb shell am instrument -w -e class space.haiz.app.preview.Rbt3OrtBenchmarkTest \
  -e ortThreads 1 "$PKG.test/androidx.test.runner.AndroidJUnitRunner"
adb logcat -d -s HAIZ-RBT3-BENCH:I
```

## 公网实验场

[打开 Intelligence Lab](https://haiz-rbt3-intelligence-lab.ceb101109.chatgpt.site)。公开版提供上一轮冻结的 38.3 MB RBT3、Exp.4 结构模型和原始 Exp.4 对照。选择 RBT3 后，浏览器读取三段字节，拼接后验证冻结 SHA-256，再本地运行 ONNX。支持输入时间、来源、历史事项、切换候选、点选原文证据和导出 JSON。页面不提交消息与历史事项。Sites 返回公网发布成功，Cloud 浏览器代理未能打开该公网地址。部署包中的分片与冻结模型逐字节一致。
