# HAIZ Intelligence Unified · 阶段性验证

以冻结的 R9 全参数部署产物为主语义模型，使用 PR #136 的 Sender Context、PR #137 的整条历史结构选择和字段融合，以及 Claude Core 的确定性检查。没有训练，也没有重新推理 GLiNER 和二郎神。本轮有 36 条新编的虚构校园通知，另保留 20 条旧回归及 54 组虚构发信人对照。数据和原始评测协议先行冻结在 `74a74d0`，文件 SHA-256 为 `98e562ddec2e1fea2d8f6ba6b497c3ef9b10cb4ab78024dea630b416732f768f`。与可访问的 R9 相关训练、回放和旧评测数据做了归一化精确去重，共检查 23,780 条记录，重合为 0。该检查不覆盖语义近重复或未取得的外部语料。此次评测由同一研究流程的作者编写。

## 真实场景与消融

完整结构与风险沿用已有评分器。时间是学生视角的精确原文证据匹配，涵盖可定位和未定时刻。整条通过仍可能存在字段级退步。所有路线的输出是建议，实际事项/提醒写入数为 0。

| 配置 | 完整消息 | R9 既有正确保留 | 时间证据 | 身份科目补全 | 额外 / 漏掉事项 | 错误历史审核 | 高风险 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Claude Core + Exp.4 | 25/36 | 25/31 | 16/27 | 0/4 | 8 / 5 | 1 | 5 |
| R9 全参数 | 31/36 | 31/31 | 24/27 | 0/4 | 2 / 2 | 0 | 1 |
| Unified 完整 | 32/36 | 31/31 | 19/27 | 4/4 | 1 / 2 | 0 | 0 |
| 关闭 Core 时间及历史校验 | 31/36 | 30/31 | 24/27 | 4/4 | 1 / 2 | 1 | 1 |
| 关闭 Sender Context | 32/36 | 31/31 | 19/27 | 0/4 | 1 / 2 | 0 | 0 |
| 关闭融合 | 32/36 | 31/31 | 19/27 | 4/4 | 1 / 2 | 0 | 0 |
| 关闭原文门禁 | 31/36 | 31/31 | 19/27 | 4/4 | 2 / 2 | 0 | 1 |
| 补充诊断 · 仅关闭 Core 时间覆盖 | 32/36 | 31/31 | 24/27 | 4/4 | 1 / 2 | 0 | 0 |

- **门禁拦掉一个不必要的待办。** 对「今晚先不要提交社团签约复印件」，原 R9 产生新事项。Unified 保留正文和待核对的否定说明，没有给学生新待办。完整结构分数因此上升 1 条，严格标签分数仍为 30/36，因为输出为待确认而未认出确定否定。
- **时间和历史应分别处理。** Core 的历史校验防止「原来的签字表先暂停使用」被当成历史审批目标。两个有明确来源的历史目标都进入人工确认。传闻、课代表转达未经确认的取消，以及只有老师昵称提示的改期均没有关联到可审核目标。Core 的时间覆盖则在五条通知缩短时间范围，包括「周一早读结束后」变成「周一早读」及「星期二午休后」变成「星期二午休」。首次看到这项冲突后增加了仅关闭时间覆盖的消融，样本相同、金标未变。实时研究页面采用这一配置，作为待独立复验的研究选项。
- **Sender Context 找回四个省略科目。** 已确认教师或课代表的科目用于补全缺失信息。正文自己写明英语的一条消息保留英语，虚构的数学教师身份没有覆盖正文。消融沿用独立来源判断，因此不能把科目增益推广成实机身份准确率。
- **融合只在旧回归观察到整条收益。** 新集关闭融合后各项上述指标相同。旧回归 R9 完整 11/20，Unified 完整 12/20，关闭融合回到 11/20。没有把这个历史改期例子当成新提升。
- **还有失败。** 昨天做小灯泡题的闲聊仍被当成事项。合唱散场后归还谱架被当成附加要求，漏掉第二个待办；示波器没电才换电池仍被标作不确定，未恢复条件待办。两个豁免中只正确匹配一个。新集的高风险分数没有覆盖所有不必要事项，因此同时看额外事项栏。

## Android 通知研究

已有通知使用权、启用应用、选中群及正文保留策略之后，debug 构建对微信、QQ、TIM 的**精确选择群**增加本地 MessagingStyle 覆盖计数。只检查当前消息列表的最后一条，并要求正文或明确发信人前缀对齐。计数包含是否有可对齐正文、显示名、结构化键和时间字段。消息时间仅做窗口合理性检查，现有接收时间字段保持原语义。计数可通过既有诊断清除操作重置。没有写入姓名、身份键、消息时间值或额外聊天正文，也不将 Android 元数据直接提升为可信角色。

此处交付代码及合成输入检查。微信、QQ、TIM 的真机覆盖率、字段含义与稳定性未验证。研究页的显式虚构角色与已核实来源开关是独立输入。

## Qwen3-4B 完整结构教师

Cloud 重试 Hugging Face 官方模型 API 时 CONNECT 返回 403，已授权私有资源仓库只有 GLiNER 和二郎神的 Release。官方 6-bit MLX 权重需在 Apple Silicon 上运行，目前没有教师真实生成。Mac 入口使用三个固定示例、统一 JSON Schema、贪心采样以及整个消息的独立身份和历史上下文。逐条校验 JSON、任务归属和原文跨度，保存模型文件哈希、Schema 哈希、Prompt 代码哈希和实际生成。有效输出复用评分器，解析失败计入原总分母，并可查看原文。未开展蒸馏。

在 Apple Silicon 上用可访问 Hugging Face 的网络取得官方快照，选择并记录官方版本。下载完成后可断网运行。所需 Python 包为 mlx-lm 与 jsonschema。官方权重约 3.14 GB，另需 tokenizer 和推理内存，仅用于研究。[官方模型文件清单](https://huggingface.co/Qwen/Qwen3-4B-MLX-6bit/tree/main)

    p=native/intel-lab/unified
    PYTHONDONTWRITEBYTECODE=1 python "$p/prepare.py" /tmp/haiz-unified-scenarios.jsonl
    hf download Qwen/Qwen3-4B-MLX-6bit --revision "$QWEN_REV" --local-dir /path/to/official-qwen
    python "$p/teacher.py" /path/to/official-qwen /tmp/haiz-unified-scenarios.jsonl /tmp/haiz-qwen.json
    TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs "$p/compare-teacher.mjs" "$p/results/unified.json.gz" /tmp/haiz-with-teacher.json.gz /tmp/haiz-qwen.json
    python native/intel-lab/pretrained/report.py --combined /tmp/haiz-with-teacher.json.gz /tmp/unified-with-teacher.html

## 复现与研究页面

    p=native/intel-lab/unified
    PYTHONDONTWRITEBYTECODE=1 python "$p/prepare.py" /tmp/haiz-unified-scenarios.jsonl
    TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs "$p/evaluate.mjs" /tmp/haiz-unified-scenarios.jsonl native/intel-lab/pretrained/results/diagnostics.json.gz "$R9_DEPLOYED" /tmp/haiz-unified.json.gz
    python native/intel-lab/pretrained/report.py --combined "$p/results/unified.json.gz" /tmp/unified-replay.html
    node native/web/scripts/build-structure-preview.mjs ./NEW_LAB_DIR --fields "$FIELDS_ONNX_ROOT" --fusion "$FUSION_ONNX_ROOT" --unified --external-diagnostics

研究构建含实时浏览器 Unified、冻结评测回放、已有 Fusion 以及 PR #137 的回放。正式构建没有启用这些入口。Unified 运行时只需现有 R9 与 Exp.4 权重，合计约 42 MB；研究 Lab 里其他对照权重按实验单独加载。未改变手机发行权重、默认引擎或正式发布渠道。
