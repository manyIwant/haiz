# HAIZ Intelligence · 外部预训练模型实测

在 PR #136 冻结的 20 条虚构通知上验证两套官方权重。沿用同一批正文、金标、历史上下文、Core + Exp.4、R9 及评分器。全过程离线推理，无微调。原有 54 个 Sender Context 情境随归档保留。下列数字属于开发诊断。

## 权重核验

从已授权的 GitHub 私有资源仓库下载 Release 附件。二郎神下载 TAR 和校验清单。GLiNER 下载 35 个分卷、CHUNKS.json 与 SHA256SUMS.txt。

| 模型 | Release | 完整 TAR 大小 | 完整 SHA-256 |
| --- | --- | ---: | --- |
| 二郎神 | erlangshen-nli-864d25be3ce5 | 409313280 | `1a41fd76876b81d486fe9cfdff46ab2ff658f43236eaae064807591bd922bd32` |
| GLiNER | gliner2.5-multi-7b005274e82d | 1167093760 | `f9fc20634618d0dcc53b2695b8efed2d99f7db56a0a0edd732edbd6d0aa43c99` |

35 个分卷逐个通过长度及 SHA-256 校验，再按数字顺序合并。两份 TAR 的完整哈希与固定值一致。解压后依据 HAIZ-SNAPSHOT.json 校验来源、revision、许可证、文件长度、本地 SHA-256 和清单所列上游 LFS 哈希。附带的许可文件也处于已验证 TAR 的哈希覆盖之内。归档含逐分卷和内部文件的证明，研究分支无教师权重。

| 模型 | 上游 revision | 运行 |
| --- | --- | --- |
| GLiNER 2.5 Multi | `7b005274e82da37dcf1f5fd9d6a2ef413c6a004c` | GLiNER2 2.2.0 的 AutoExtractor 识别该快照的 boundary 架构，并严格加载状态字典。 |
| Erlangshen NLI | `864d25be3ce5e90d9193cb49d9fbd52722cdc6b0` | Transformers 4.46.3、PyTorch 2.8.0+cpu，检查无缺失、尺寸不匹配的模型参数。 |

GLiNER2 源码固定在 `5be80525b648a2fb20246958421b885ae9e49fbb`。模型标签、作用域假设、置信分及采用和拒绝原因均可逐条复核。CPU 耗时记录包含诊断路径的所有分支和探针，同批跑过其他推理，不能用它估算手机延迟。这些教师仅用于研究，手机端模型包保持原有部署。

## 逐条回放

Fusion Lab 研究构建可打开「预训练模型逐条对照」页面。同屏选择任意两条路线，点击证据高亮原文。GLiNER 显示字符切分的字段、跨度和原生结构候选，并可展开空白切分、中文标签与关系的原始输出。二郎神显示金标命题与实际标签，另列由 R9、Claude 的候选原文产生的命题、三类概率和历史候选。融合页显示各路线的遗漏、额外事项、字段来源和采纳原因。浏览器回放这批冻结实测，现有 Fusion 页面继续支持其自身的本地实时推理。

| 路线 | 完整消息 | 任务精确率 / 召回率 | 精确归属字段 | 高风险 |
| --- | ---: | ---: | ---: | ---: |
| A · Claude Core + Exp.4 | 5/20 | 71.4% / 71.4% | 6/93 | 5 |
| B · R9 全参数 | 11/20 | 75.0% / 85.7% | 37/93 | 1 |
| E · R9 + GLiNER | 11/20 | 75.0% / 85.7% | 38/93 | 1 |
| F · R9 + 二郎神 | 11/20 | 75.0% / 85.7% | 37/93 | 1 |
| G · Claude + R9 + 外部辅助 | 12/20 | 78.3% / 85.7% | 38/93 | 1 |
| 对照 · Claude + R9 | 12/20 | 78.3% / 85.7% | 37/93 | 1 |
| 对照 · R9 + 原文门禁 | 11/20 | 78.3% / 85.7% | 37/93 | 0 |

### C · GLiNER 字段与归属

固定阈值 0.50，字符切分找回 13/93 个精确字段，20/93 个同类型容忍匹配，产生 39 个候选字段。容忍匹配要求交集长度达到较长跨度的 50%。原始空白切分精确 0/93，字符切分加中文 Schema 名称精确 9/93。字符切分的事项候选跨度 8 个，其中 2 个匹配 21 个金标事项。原生结构记录返回 7 个锚点，其中 1 个匹配，三个关系 Schema 合计没有输出。没有把这些锚点转成 HAIZ 事项。

- **第一条**，R9 把「四楼办公室」含在作业对象里。GLiNER 独立给出了完整地点跨度，E 补回一个有正确归属的地点。
- **第二条**，GLiNER 把「学校借出的秒表」里的单字「校」标为地点，E 和 G 均接受了该候选，暴露了唯一原文归属校验的局限。
- **第十条**，GLiNER 抽出「旗杆套」，但 R9 把收起计时表与归还旗杆套合成一项。单独找回跨度未修复拆分或附加要求归属。
- **第十二条**，G 在 Claude 的改期结构中补上「周三下午五点半」字段。E 和 G 各接受 5 个 GLiNER 字段，其中 1 个符合该路线的精确金标，另外 4 个未精确匹配金标。第 1、12 条是两种锚定路径取得的不同收益。

### D · 二郎神语义验证

PR #136 固定的 24 条人工命题答对 23 条。支持 13/13、矛盾 6/6、未知 4/5。「听说走廊彩排取消还没确认」的正式取消命题金标证据不足，模型判为矛盾。消息本身不授权变更。

独立地对解析器实际生成的事项范围构造命题。R9 的 18 个匹配金标事项候选中只有 3 个被判为支持，6 个未匹配候选中有 4 个被判为支持。第 16 条的孤立「今晚八点以前」被 R9 切成事项，NLI 仍判为支持。第 18 条错误的豁免事项，自动构造的肯定命题被判矛盾，概率 74.5%，同时有 24.7% 的支持概率。F 的冻结门槛是矛盾至少 80% 且支持最多 15%，外加原文否定或不确定作用域证据，因此没有执行降级。只用原文门禁的消融少了 1 个高风险事项，但仍未完整理解这条通知。

第 14 条正确的历史取消候选得到了约 90% 支持，两个错误候选的最高类别也都是支持（约 59% 和 64%）。第 12、17 条的真正历史目标在 NLI 中均为证据不足。历史候选保持 Core 匹配的权重、来源门禁与人工确认。

## 融合净收益与理论上限

E 只在唯一覆盖证据的现有结构上补字段，复用 Fusion 字段冲突检查。F 仅能将符合门槛和作用域证据的事项降为待确认。G 对原文和来源均支持的历史变更可选用 Claude 的完整结构，其他情况以 R9 为主。两条路线的最终事项列表没有相加。G 修复了第 12 条且未损失 R9 原先正确的通知。去掉两个教师仍修复同一条；相比 Claude，G 仍漏解第 18 条。两套教师尚无可归因的完整消息增益。

- A、B 逐消息 Oracle 为 13/20，加入 E、F、G 仍为 13/20。第 136 号 PR 报告的 14/20 包括 R8/R10 和其他 R9 版本，模型集合不同。
- 相同融合集合的正确归属字段 Oracle 从 38/93 到 40/93。R9 全局精确字段 44/93；理想地从 GLiNER 原始跨度挑选正确补充，最多到 48/93。实际 E 补回 1 个正确归属字段。
- 没有观察到明显的完整事项收益，因此本轮保留 20 条开发诊断，未启动新留出验证、蒸馏或迁移训练。

## 复现

验证脚本使用固定 Release 指纹。以下下载命令需要有权读取资源的 GitHub CLI，私有权重保存到仓库之外。

    p=native/intel-lab/pretrained
    w=/path/to/work
    mkdir -p "$w/nli" "$w/gliner"
    gh release download erlangshen-nli-864d25be3ce5 -R manyIwant/haiz-intelligence-weights -D "$w/nli" -p '*.tar' -p '*SHA256SUMS.txt'
    gh release download gliner2.5-multi-7b005274e82d -R manyIwant/haiz-intelligence-weights -D "$w/gliner" -p '*.tar.chunk*' -p '*CHUNKS.json' -p '*SHA256SUMS.txt'
    python "$p/verify_release.py" erlangshen "$w/nli" "$w/nli/unpacked" > "$w/nli-verified.json"
    python "$p/verify_release.py" gliner "$w/gliner" "$w/gliner/unpacked" > "$w/gliner-verified.json"
    python "$p/prepare.py" "$w/diagnostic.jsonl"
    OMP_NUM_THREADS=2 python "$p/external.py" gliner "$w/gliner/unpacked/gliner2.5-multi-7b005274e82d" "$w/diagnostic.jsonl" "$w/gliner.json"
    OMP_NUM_THREADS=2 python "$p/external.py" erlangshen "$w/nli/unpacked/erlangshen-nli-864d25be3ce5" "$w/diagnostic.jsonl" "$w/nli.json" --baseline "$p/results/diagnostics.json.gz"
    TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs "$p/fuse-external.mjs" "$p/results/diagnostics.json.gz" "$w/gliner.json" "$w/nli.json" "$w/gliner-verified.json" "$w/nli-verified.json" "$w/external-comparison.json.gz"
    python "$p/report.py" --combined "$w/external-comparison.json.gz" "$w/external-diagnostics.html"

用已归档输出可以直接重建报告。

    python native/intel-lab/pretrained/report.py --combined native/intel-lab/pretrained/results/external-comparison.json.gz /tmp/external-diagnostics.html

将同一报告加入 **Fusion Lab 研究构建**，需要已归档的 Fields 和 Fusion ONNX 目录。教师权重不进入发布目录。

    node native/web/scripts/build-structure-preview.mjs ./NEW_LAB_DIR --fields "$FIELDS_ONNX_ROOT" --fusion "$FUSION_ONNX_ROOT" --external-diagnostics
