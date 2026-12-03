# R10 开源技术与数据审计

本轮从各上游仓库的可核对提交读取实现与许可。代码许可和语料、权重的授权分开判断。没有导入其他 Encoder 或教师权重，唯一的端侧 Encoder 仍是已经过校园训练的 RBT3。表内日期是本次检出提交的提交日期。

| 项目 | 固定提交及许可 | 复用与验证 |
| --- | --- | --- |
| [OmniEvent](https://github.com/THU-KEG/OmniEvent) | `ec72e72763f191c577ea92f4c70b4172f604cbac` · 2024-12-18 · MIT | 审阅 ED/EAE、论元和事件触发词表示以及 `docs/source/tutorials/preprocess.rst`。其任务表示适合校园 Frame，原始框架需要 Python、Torch、Transformers 和额外模型。本轮保留现有可部署事件结构，未运行完整框架或引入预训练文件。DuEE 的数据许可独立。 |
| [bert4torch](https://github.com/Tongjilibo/bert4torch) | `12d9009c67a7f8225de54a501a0645d2e7412b44` · 2026-05-13 · MIT | 直接提取 `bert4torch/layers/global_point.py` 的 GlobalPointer 和 EfficientGlobalPointer，并保留 MIT 全文。隔离模块时移除未启用的 RoPE 依赖，现有 BERT 已有绝对位置向量。已用真实 RBT3 隐状态训练与导出。支持多类型重叠跨度。每个头每窗 O(L²)，实测成本见导出记录的 16、64、128 token 输出张量字节。 |
| [GPLinker](https://github.com/bojone/GPLinker) | `461fb1f5c9a828356daabd6d75d71a0cc1ff7f9a` · 2022-02-21 · 仓库顶层未见许可证 | 算法参考。实际复用 MIT bert4torch 的 `examples/relation_extraction/task_relation_extraction_gplinker.py` 的头尾对齐结构及同一 Pointer 组件。只用 PyTorch、NumPy，事件头尾×字段头尾成对打分可导出；未复制原始项目代码或权重。 |
| [FastIE](https://github.com/xusenlinzy/FastIE) | `02e0d0f2ed78e8cb21ac4af647fe1d574bd5b72b` · 2024-12-31 · Apache-2.0 | 模型清单与实现用于比较 TPLinker、CasRel、GPLinker、W2NER 和嵌套／不连续抽取。W2NER 更适合不连续实验，但密集 token 图开销更大，且本轮训练数据稀少。未并入整个框架或项目权重。 |
| [HanLP](https://github.com/hankcs/HanLP) | `959a6966f6e7e26d2e89c4112ca9bafbe32eb743` · 2026-11-06 · 项目代码 Apache-2.0 | 中文模型 README 说明仅供研究与教学，多语模型通常 CC BY-NC-SA 4.0。词性、依存和 SRL 可作训练侧候选，不下载、不重分发该权重。模型许可不能由代码许可推导。 |
| [Microsoft Recognizers-Text](https://github.com/microsoft/Recognizers-Text) | `da7edcff59f669b2a460ab9d400e36298f0d658e` · 2026-01-23 · MIT | 实际运行官方 JavaScript npm 包并固定版本。用中文日期、相对时间、区间、截止、中文数字、英文 am/pm、模糊时间与原文 Span 的共用 20 例对照。暂作评估辅助，手机和 HAIZ Core 仍无需新增运行依赖。 |
| [JioNLP](https://github.com/dongrixinyu/JioNLP) | `b8f686f2678c3343b268654f42135be6063db739` · 2026-11-27 · Apache-2.0 | 实际使用官方 Python `jionlp==1.5.29` 的 `ner.extract_time`、`parse_time`，跑相同 20 例。原文范围精确 8/20、检测 11/20。依赖 NumPy、词典和 Python 包，不放进手机。 |
| [Doccano](https://github.com/doccano/doccano) | `ab6b765ea326d07b2b806a4280cd097565e62321` · 2026-01-17 · MIT | 对齐 `backend/data_export/models.py` 公布的 `entities`、`relations` JSONL 结构。增加无 Django 运行依赖的校验与转换，支持重叠 Span、字段归属和共享时间，审核及独立组元数据必需。没有另做标注平台。 |
| [UD Chinese-GSD](https://github.com/UniversalDependencies/UD_Chinese-GSD) | `d01c0c04c7de341c85212f30c184d9b16a516ccc` · 2026-11-10 · CC BY-SA 4.0 | 真正训练了 1,000 条训练分区依存转字段对照。只映射原文 VERB、`obj/iobj` 和 `obl:tmod`，不把缺失的条件标为真实语义。衍生样本以 CC BY-SA 4.0 管理。发布的 R10 快照未使用该语料；复现实验时从上游获取，本仓库不复制语料。 |
| [FewFC](https://github.com/TimeBurningFish/FewFC) | `ec6cac90238c04b45d4512a695ee6375fc72af2f` · 2021-09-02 · 语料 CC BY-SA 4.0 | CASIA 小组发布，数据由招商银行收集。事件角色可迁移，但金融字段和校园条件有明显分布差异。本轮选择依存谓词和对象的单独迁移实验。 |
| [DuEE](https://www.luge.ai/#/luge/dataDetail?id=6) | OmniEvent 锁定提交引用百度原始发布页；未确认可公开重分发的条款 | 不下载训练数据、不从开源实现的代码许可推导授权。 |
| [CLUENER2020](https://github.com/CLUEbenchmark/CLUENER2020) | `2e8fccd1b8cde6b471fe440b9d766e920fb418ab` · 2022-11-21 · 顶层未见许可文件，数据页未提供重分发依据 | 查看细粒度实体类型和 Span 约定。未训练、未归档原始数据。 |

RBT3 权重来源和许可证见 [既有发布声明](../../web/public/models/exp4-structure/NOTICE.txt)。R10 新训练没有引入商业 API、云推理依赖或私密学生对话。
