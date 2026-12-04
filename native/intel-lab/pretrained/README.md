# HAIZ Intelligence · 预训练模型与发信人上下文

后续已从授权的 GitHub Release 取得官方 GLiNER 和二郎神权重，并完成离线实测。以下是 PR #136 的冻结记录。[外部预训练模型实测](EXTERNAL-VALIDATION.md)

本轮暂停训练。20 条虚构通知用于发现开发问题，覆盖作业、多事项、无标点、附加要求、豁免、条件、传闻及历史变更。诊断时间固定在 2026-11-29 20:00 中国标准时间。新语料 SHA-256 为 `4423785b68b7a05fde7821d3c543bc1fae6385eb2c70e0640ea912d82be0ae28`。路由使用 Fusion v2 已冻结配置，保留 R8–R10 权重和旧评分器。以下数字只描述这批开发诊断。

## 逐条结果

`results/diagnostics.json.gz` 保存 20 条原文、金标、实际输出、54 条发信人对照、完整的原生 Core + Exp.4 输出及权重校验值。浏览器报告支持任意两路同屏、字段归属增减、漏报和误报、语义时间、历史候选及原始评分输入。完整消息和精确字段归属沿用各自的 Fusion 指标。Claude 路线使用随仓库提供的 Core + Exp.4。可选 Lite/Deep 权重未装配。

| 路线 | 完整消息 | 任务 F1 | 精确归属字段 | 高风险计数 |
| --- | ---: | ---: | ---: | ---: |
| Core | 8/20 | 66.7% | 7/93 | 4 |
| Claude Core + Exp.4 | 5/20 | 71.4% | 6/93 | 5 |
| R8 | 8/20 | 63.8% | 34/93 | 2 |
| R9 全参数 | 11/20 | 80.0% | 37/93 | 1 |
| R9 条件扩充 | 9/20 | 75.6% | 35/93 | 1 |
| R10 Biaffine | 9/20 | 60.5% | 40/93 | 2 |
| R10 独立起止 | 9/20 | 66.7% | 34/93 | 2 |
| R10 GPLinker 2,000 组发布版 | 9/20 | 60.5% | 33/93 | 2 |
| Fusion v2 按需路由 | 8/20 | 66.7% | 29/93 | 4 |
| Fusion v2 按需字段融合 | 8/20 | 66.7% | 30/93 | 4 |
| R8–R10 投票与字段融合 | 9/20 | 69.6% | 36/93 | 2 |

逐消息 Oracle 为 14/20。全局精确字段 Oracle 为 70/93，归属也正确为 56/93。按需融合调用 15/20 次深度模型，保住 Claude 原先成功的 4/5 条，整体低于 R9 全参数版。R9 找回了“文件名写组号”的事项归属。Claude 找到橙色楼梯展板试放的历史变更，R9 这一例产生事项和来源错误。第二组交截图的豁免也是 Claude 通过而 R9 全参数版失败的一例。无标点的领器材箱、备用脚垫与登记座位号，各主线共同出错。

## 权重、许可与本地运行

用户授权重试后，Cloud 访问 Hugging Face 的模型和数据 API 仍在 CONNECT 阶段返回 403。带沙箱额外权限的 GLiNER 官方请求也返回 403。Cloud 环境变更接口拒绝放行 Hugging Face 及权重 CDN，返回 `The published configuration does not allow this network access.`。星辰发布者列出的 ModelScope 页面在当前机器上也返回 CONNECT 403。以下为公开仓库和文件清单审计。GLiNER、二郎神、Qwen 和星辰均未取得本地权重，本轮没有实际推理输出或性能得分。

| 项目 | 核实内容和运行要求 | 候选用途 |
| --- | --- | --- |
| GLiNER2 和多语言 GLiNER2.5 | 上游代码及模型卡标 Apache-2.0。约 287M，mDeBERTa Encoder，公开 Safetensors。用上游 `gliner2[local]` 的 PyTorch 本地运行。GitHub 仓库未随附目标权重。 | 检查时间、地点、材料、人群的证据跨度。对照中文无空格分词及字段归属。 |
| 二郎神 RoBERTa-110M-NLI | 模型卡标 Apache-2.0。作者使用 BERT 序列分类，标签依次为 contradiction、neutral、entailment。用 PyTorch 和 Transformers。若快照只发布 `.bin`，使用 PyTorch 2.6+ 安全加载。 | 核对已有命题是否获得正文支持。传闻不能凭 NLI 取得变更审核权限。 |
| 星辰 29B Intent | 发布者将代码和模型标为 Apache-2.0。MoE 约 29B 总参数、4B 激活，按 BF16 约 58 GB，官方支持 vLLM/SGLang。Cloud 实测限制约 8 GiB 内存，无可用 GPU。 | 用固定 Schema 抽取意图与槽位。当前实例无法容纳官方 BF16 运行。 |
| 星辰公开训练集 | 数据卡标 Apache-2.0，约 275 万条，包含 61 个公开来源及自有数据，涉及意图和槽位、实体、关系及事件抽取。未下载原始样本。 | 优先审查中文事件、关系、否定和条件子集。各来源的许可、去标识化与划分分别核对。 |
| CMPA-SLU | GitHub 提供 Full、Partial 设定归档，根许可证 Apache-2.0，发布者声明已经匿名化。Full 划分实读为训练 4,685、验证 1,550、测试 1,585。 | 适合口语意图、手机命令和槽位对照。训练集表面词检索中校园 9 条、条件 8 条、豁免 1 条、变更 52 条、计时 175 条。没有导入原始语料。 |
| Qwen3-4B-MLX-6bit | 官方文件目录标 Apache-2.0，模型 Safetensors 为 3.14 GB，另有 Tokenizer。目标运行时为 Apple Silicon 上的 `mlx-lm` 与 Metal。 | 完整结构候选与证据审核。Linux GGUF 若加入需单独注明量化和运行时。 |

来源：[GLiNER2](https://github.com/fastino-ai/GLiNER2) · [GLiNER2.5 模型卡](https://huggingface.co/fastino/gliner2.5-multi-v1) · [二郎神模型卡](https://huggingface.co/IDEA-CCNL/Erlangshen-Roberta-110M-NLI) · [二郎神标签配置](https://huggingface.co/IDEA-CCNL/Erlangshen-Roberta-110M-NLI/blob/main/config.json) · [星辰发布说明](https://github.com/XingChen-AGI/Xing4.0-29B-Intent) · [星辰数据卡](https://huggingface.co/datasets/XingChen-AGI/Xing4.0-29B-Intent-oss) · [CMPA-SLU](https://github.com/XingChen-AGI/CMPA-SLU) · [Qwen 文件与许可](https://huggingface.co/Qwen/Qwen3-4B-MLX-6bit/tree/main)

## Android 通知监听

以下为静态代码审计。没有厂商版本或受控真机采样。

| 字段 | 微信、QQ、TIM 的当前读取路径 |
| --- | --- |
| 正文 | 优先 EXTRA_BIG_TEXT，随后 EXTRA_TEXT。应用可能提供截断、折叠或隐私隐藏的文本。现有监听过滤持续通知和汇总通知。 |
| 群标题 | 依次使用 EXTRA_CONVERSATION_TITLE、EXTRA_SUB_TEXT、EXTRA_TITLE。后两项可能仅是通知界面标签。应用还要通过已启用来源、用户选择群等现有过滤。 |
| 发信人 | Java 监听未保存独立发信人字段。Web 可从“[n条] 发信人: 正文”模式尝试提取显示名。不同应用和版本的可用率未知。 |
| 时间 | 保存 getPostTime()，缺失时取监听端时间。该值描述通知发布时间或接收时间。 |
| 结构化消息 | 若应用发布 MessagingStyle 消息，Message 可含 Person、消息正文和消息时间。当前监听未读取 EXTRA_MESSAGES。需要真机验证三个应用的字段覆盖及稳定标识。 |

源码：[Java 监听](../../android/app/src/main/java/space/haiz/app/preview/HaizIntakeListener.java) · [采集策略](../../android/app/src/main/java/space/haiz/app/preview/HaizIntakePolicy.java) · [Web 通知解析](../../web/src/intake/analyze.ts) · [Android Message API](https://developer.android.com/reference/android/app/Notification.MessagingStyle.Message)

## 发信人同正文对照

每个情境保持正文不变，分别设定确认教师、课代表、班长、普通同学、未知和同名未确认。九个情境覆盖同群历史歧义、跨群、正文已有科目、已确认学科和冒用昵称。复用 Core 校园词典、原文偏移、历史评分、Profile 维度和 RBT3 来源参数。独立 SenderContext 对象进入 Core 和 RBT3 研究入口，RBT3 Encoder 的正文 token 无改动。用户确认角色只参与本地辅助；同群候选必须有正文支持，歧义不给出确定目标，符合条件的变更也仅提交人工确认。

| 指标 | Core 无上下文 → 有上下文 | R9 无上下文 → 有上下文 |
| --- | ---: | ---: |
| 来源策略归类 | 22/54 → 54/54 | 22/54 → 54/54 |
| 科目 | 14/18 → 18/18 | 14/18 → 16/18 |
| 适用人群 | 8/18 → 12/18 | 8/18 → 10/18 |
| 历史变更判断 | 28/30 → 30/30 | 28/30 → 30/30 |
| 错误审核建议 | 0 → 0 | 0 → 0 |

已确认角色是控制变量，54/54 衡量来源策略的一致性。历史变更正例从 0/2 到 2/2，其余为保守负例。RBT3 在漏抽的一条作业上未能用上下文补回候选，两路也未可靠抽出正文显式的“第二组”人群。

研究中本机映射支持确认、编辑和删除。当前 Profile、来源应用、精确群及结构化发信人标识共同决定作用域。只存随机本地密钥计算的 HMAC、确认角色、学科与适用范围。相同昵称、缺失结构化标识、换群和换 Profile 均保持未知。尚未接入正式通知流程或设置页。实验使用虚构身份和本地通知接口，未读取私人聊天数据库。

## 复现

安装现有 Web 测试依赖，从仓库根目录运行。

    bash native/intel-lab/pretrained/reproduce.sh "$R8_FROZEN_MODEL" "$R9_DEPLOYED" "$R10_MODELS" ./diagnostic-results
    python native/intel-lab/pretrained/cmpa-audit.py /path/to/Full_Category.zip

R8 使用 3c83e312…，R9 使用冻结 full 和 expanded 部署目录，R10 使用 biaffine、edges、size-2000。离线重建已归档的逐条报告。

    p=native/intel-lab/pretrained
    python "$p/report.py" --combined "$p/results/diagnostics.json.gz" /tmp/haiz-diagnostic-review.html

外部入口接收完整的本地 checkpoint，记录权重、诊断集 SHA-256 以及逐条输出。GLiNER 使用固定 0.5 阈值，二郎神使用独立命题标签表，星辰调用回环地址上的上游本地服务。外部入口只通过了静态和缺权重检查。具备 Hugging Face 访问权限的机器可从各官方模型文件页取得 revision，再下载对应快照。

    hf download fastino/gliner2.5-multi-v1 --revision "$GLINER_REV" --local-dir ./weights/gliner
    hf download IDEA-CCNL/Erlangshen-Roberta-110M-NLI --revision "$NLI_REV" --local-dir ./weights/erlangshen
    hf download Qwen/Qwen3-4B-MLX-6bit --revision "$QWEN_REV" --local-dir ./weights/qwen
    hf download XingChen-AGI/Xing4.0-29B-Intent --revision "$XING_REV" --local-dir ./weights/xing
    python "$p/external.py" gliner ./weights/gliner ./diagnostic-results/diagnostic.jsonl ./diagnostic-results/gliner.json

用 erlangshen、qwen-mlx 或 xing 切换其余模型及路径。可将逐条结果文件依次附到 report.py 参数末尾查看辅助输出。外部模型的统一评分需真实运行后检验字段和意图适配。本轮没有开展蒸馏或迁移训练。
