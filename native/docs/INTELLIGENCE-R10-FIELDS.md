# HAIZ Intelligence R10 · 字段、作用域与相对时间

研究分支基于 PR #133。冻结参考包括 R8 38.3 MB、R9 全参数微调和 R9 条件扩充。R10 训练直接在可训练 checkpoint 上继续，所有继承张量严格加载。RBT3 结构与旧输出头仍保留。部署采用研究页面和独立资源，正式引擎不接入本轮输出。

## 开源复用与实验设计

R10 从 MIT 授权的 bert4torch 提取 GlobalPointer 和 Efficient GlobalPointer，在同一个三层 RBT3 上跑真实 PyTorch 训练。GPLinker 用相同 Pointer 分别打分事件起点与字段起点、事件终点与字段终点。两端支持的关系才进入候选。BIO、BIOES、独立起止、加性 Span 与 Biaffine 都以相同词表和预训练模型作对照。全部候选使用同一个评估脚本。上游版本、许可、实际文件和未使用权重见 [OPEN_SOURCE_RESEARCH.md](../intel-lab/rbt3-fields/OPEN_SOURCE_RESEARCH.md)。

- BIO 对照继承旧类别权重，新增地点、豁免；BIOES 复用旧标签行初始化开始、内部、结束、独占。跨度头直接看整段消息 token，不依赖已经选中的切分。不同标签可以重叠，同类型候选在原始视图也完整保留。联合解码保留继承的候选切分，对跨字段切点扣分，并重排候选。跨窗超长跨度和任意不连续字段未进入本轮部署。
- GPLinker 的起点与终点双关系允许字段跟不同事项关联。专用训练包括本项字段、附加要求或共享对象归属以及共享时间。独立对照关闭重排、链接或否定冲突保护，另外跑了限制字段分数的融合版本。来源和变更证据仍由既有守门逻辑核验。实验室只展示人工确认候选。
- 公开迁移对照只带 1,000 条 UD 中文 GSD 训练样本，提取明确的 VERB、obj/iobj、obl:tmod 部分监督，不监督不存在的校园关系。单独对比直接 GlobalPointer 与带 GPLinker 的训练，最终发布包使用非迁移路线。
- 标签跨度存 UTF-16，训练按 WordPiece 的精确字符边缘映射。独立新集中 68 个条件跨度均可表示。单模型原始字段、候选切分、规则后事项和历史排序分别保留。旧严格消息评分器不变。原始字段精确／容忍用原文 UTF-16 对齐，容忍允许两端各偏 1；条件作用域要求正确 Span 同时归属正确事项。
- 时间输出有原文、类型、参考事件、前后或待明确关系、已知日期、时刻、区间与不确定性。未归一化事件保留原文且不填时间戳。单独报告语义时间归属与严格共享时间。时间端到端评估的语义种类和部分日期取同一时间表示器对金标跨度的判断，因此是证据保真和一致性检查。另用 20 个手写约定做时间类型与日期时刻测试。

## 数据与学习曲线

327 组既有手写语义用于回放。新增 5,000 组由 30 个校园情景素材及 12 种不同事件图规则生成，改变动作组合、对象、作用域、时间共享、来源和附加要求归属。它们是模拟计划，不能等同于 5,000 条人工独立原创语义。生成器锁定种子，训练每组只取一种格式。分规模取同一固定序列的前缀，500、1,000、2,000、5,000 均**实际训练**，总组数包含 327 组回放。保持同一开发集和评分器。

开发 12 组共 24 条。新内部留出 74 组、148 条，由同一研究作者手写。留出与模拟素材独立，按语义组隔离。语料审计未发现归一化全文重叠，留出与训练标准写法最高字符二元组近似度 0.117。既有数据留在原回归档案，未重新当作盲测。Doccano 导入支持重叠跨度、关系、来源许可、组号、人工审核标志及 code point 到 UTF-16 转换。外部作者盲测尚未取得。

流程记录语料种子、父权重 SHA、词表、训练组数、真实轮数和阈值。18 组训练以 2 vCPU 配额的 PyTorch 为主，缓存冻结 Encoder 的全序列隐状态只用于重复比较，其余部分／全参用活模型和旧输出 KL 约束。部分／全参是 3 轮每轮 32 批的预算对照，冻结比较多跑完整语料轮；不能从这轮判断完整预算的全参上限。本轮没有新增更大模型。

## 训练与恢复

从资料目录解包 R10 研究权重，运行下列命令恢复最佳训练状态。归档含完整 R8 父权重与本轮不丢精度的新增头、当前及最佳权重、Optimizer、Scheduler、RNG、词表、哈希、曲线及 38.98 MB ONNX。通过严格加载与逐值比较验证恢复。各路线短期工作记录也保留在本任务工作目录。

```sh
R10=native/intel-lab/rbt3-fields
python "$R10/restore.py" parent/r8-parent.pt training/best.pt restored.pt
python "$R10/export.py" parent/r8-parent.pt training/best.pt onnx/vocab.txt onnx/clause-model.json r10-export
```

复现实验继续沿用 R9 Python 环境。运行 `data.py R9_RECORDS OUTPUT --ud PATH_TO_UD_TRAIN`，再运行 `features.py PARENT VOCAB RECORDS CACHE` 与 `train.py PARENT CACHE OUTPUT --mode gplinker --groups 2000 --epochs 4`。开发与训练的固定初始记录不含后补的 32 组留出，最终评分文件使用 `--extended-holdout`。训练脚本提供 CPU/MPS 和 `--resume` 路径。R9 的 MLX 前向探针仍可比较共同 Encoder；R10 的 Pointer 训练本轮在 CPU 跑完，M5 实机未测。

## Android 与 Lab

Android instrumentation 延用 R9 工具。[R9 基准步骤](INTELLIGENCE-RBT3-CONTINUAL.md)可直接使用本轮的 ONNX 和原有 `field_logits` 接口。在 Linux x86_64 用同版本 ONNX Runtime 1.24.3 Java SDK 跑完了单窗及 4×64 批次。Android 设备、设备 PSS、Apple M5 仍待连接；不以主机速度推断手机表现。

研究 Lab 提供 R8、R9、R10 的同屏结果。原始字段、边界候选、结构字段、条件归属与时间来源和规则修正可追踪；用户输入留在浏览器。R10 资源用哈希验证，分片仅为静态托管限制。独立预览构建使用 `node native/web/scripts/build-structure-preview.mjs OUTPUT --fields MODEL_DIR`，其中 MODEL_DIR 包含 r9 和 r10 的词表、元数据和模型，R8 来自已冻结的仓库资源。
