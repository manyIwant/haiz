# HAIZ Unified · 独立 Android 与云端教师

## Android 实验版

包名 `space.haiz.app.preview.unified`，桌面名称 **HAIZ Unified**，使用独立的调试签名、应用存储和通知权限，能与正式版并存。保留原产品页面、事项确认和样式。正式版资源和更新清单仍沿用原文件。实验版屏蔽正式更新入口。包内两份 ONNX 共 **42,126,286 字节**，其他教师和研究模型不打包。

APK 及完整续训最佳 checkpoint 已归档到私有权重仓库的独立研究分支。APK 的 SHA-256 是 `de641ea9b7ac53b0ab2b668505776aa8ae930b4ac5b2ed9f2c81d4e257c6dae1`。下载由具备现有访问权的 GitHub 账号完成。[APK](https://github.com/manyIwant/haiz-intelligence-weights/blob/experiment/haiz-unified-product-artifacts/unified-product-r9/HAIZ-Unified-Android.apk) · [归档及校验清单](https://github.com/manyIwant/haiz-intelligence-weights/tree/experiment/haiz-unified-product-artifacts/unified-product-r9)

在实验 App 的收件设置中授权通知读取，开启微信、QQ 或 TIM，并选择虚构测试群。调试收件识别组信号并精确匹配已选群，后续由 Unified 在打开 App 后处理队列。可用结构化键经本机加密散列形成群内标识；缺失时保持未知。Android 报告的通知时间作为当前相对时间参考。消息级发送时间目前仅统计是否存在且合理，不将其当作经过验证的发送时间。

收件卡呈现原文、候选事项、时间依据、推理耗时及人工确认理由。只有在结构化键可用时才显示角色确认。由用户选择角色和学科，映射留在本机。教师角色可产生有原文及历史证据的审核建议，两步确认后才写入。选择待办的「加入」后，在事项详情可为未来时间设置、更新或取消本机提醒。通知只显示通用标题，无聊天内容。Android 使用省电模式下也可能延迟的非精确闹钟。应用数据清除或设备重启后需重新设置提醒。

### vivo S10 验证

用虚构测试群执行一个普通作业、一个否定待办、两个同正文不同发信人、一个已核实改期和一个未核实改期。再用同一群试重复通知、手机息屏、省电、弱网和飞行模式。只有 app 同意、精确群匹配且通知正文可见时才会导入。记录收件诊断的各应用总数、正文对齐、显示名、结构化键和消息级时间覆盖，查看每条收件卡的依据。确认取消历史项和普通待办前没有自动写入，查看事项详情设置一条未来的本机提醒。通过工程机或调试设置可以记录冷/热推理时间、`adb shell dumpsys meminfo space.haiz.app.preview.unified` 的 PSS 与电量前后差。本轮完成构建、签名、包名及自动测试检查，未验证 vivo 真机接收、后台、耗电、断网或推理延迟。

如需重建 APK，从仓库根目录安装现有 Node、Java 21 和 Android SDK 36 依赖，再运行：

    bash native/intel-lab/unified/product/build-apk.sh /path/to/frozen-r9 ./unified-apk

脚本核对 R9 SHA-256 和词表，构建有独立包名的 debug APK，核查签名及包内模型库存。不从正式签名机密取签名。

## 新冻结集

28 条新虚构通知、24 个场景，另回归 PR #136 的 20 条和 #138 的 36 条。原有各代完整归档保留。本轮不以相似场景数量充作独立作者背书。锁定 SHA-256 和分组方法见 [评测协议](protocol.md)。归一化精确相同检查覆盖可访问的早前数据，计 23,816 条，零重合。

| 配置 | 完整 | 严格语义 | 正确归属字段 | 时间证据 | 额外 / 漏掉 | 错误历史变更 | 高风险 | 人工确认消息 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Claude + Exp.4 | 14/28 | 12/28 | 8/95 | 9/20 | 6 / 4 | 1 | 3 | 4/28 |
| R9 全量版 | 20/28 | 20/28 | 44/95 | 13/20 | 4 / 4 | 0 | 2 | 9/28 |
| Unified 冻结配置 | 20/28 | 19/28 | 44/95 | 13/20 | 4 / 4 | 0 | 2 | 10/28 |

Unified 保留 R9 的 19/20 条正确消息。「明天先不要发中期项目照片」不再生成待办，却在「刚发的植物拓印交流今天确定取消」多生出「交流」待办。该条来源和历史目标仍正确。逐模块消融表显示，关闭融合保住该消息原结构，但少找回 1 个可人工审核的历史目标。两条有明确来源的历史变更均经审核门禁，两个豁免都匹配；附加要求归属 1/2、共享行动和共享时间均为 0/1。旧 56 条完整正确 R9 42/56、Unified 44/56。在新集仍有多事项、条件与闲聊失败，尚无证据认为所有场景更安全或更准确。

Lab 的 [本机独立作者入口](author.html)让用户录入或审核虚构通知，导出 TSV 供另外冻结。先做人工复核与去重，用 `prepare.py --fixture PATH --count N` 取得 SHA-256，再将已审定指纹作为 `HAIZ_REVIEWED_SET_SHA256` 运行评分。第三方编写的数据尚未收到。

## 官方教师

Cloud 确认为 Linux x86-64、2 个配额核心、8 GiB 内存、无 GPU。已验证 llama.cpp 官方 Linux CPU 包 b12973，提交 `59b716523`。网络权限从受限改为允许公网后，以下 GGUF 通过官方文件长度和 SHA-256 复核。推理在云端本机离线完成。

| 规格 | 字节 | 固定 revision | SHA-256 |
| --- | ---: | --- | --- |
| Qwen3-4B Q4_K_M | 2497280256 | a9a60d009fa7ff9606305047c2bf77ac25dbec49 | 7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5 |
| Qwen3-4B Q5_K_M | 2889513184 | a9a60d009fa7ff9606305047c2bf77ac25dbec49 | aca596860e8cb40af6539e3f2ea40df305f42515deac56d49c08d39a02e6533f |
| Qwen3-8B Q4_K_M | 5027783488 | 6a569868d07d3bd59e8b97fb001bf8c0b254bb20 | d98cdcbd03e17ce47681435b5150e34c1417f50b5c0019dd560e4882c5745785 |
| Granite 4.0 H Micro Q4_K_M | 1942564512 | 4a3531463f3d8d2294ee6f629e2f691f15f8f5c3 | bcc78b9b25450101d1ad90d4b9a264e1bac892f534dfb76066f4eec792fdf023 |

许可证 Apache-2.0，GGUF 内含分词器和聊天模板。使用 CPU llama.cpp，主要对照 4B Q4，4B Q5 用于量化对照，8B Q4 用于规模对照。8B 运行时需留出 KV 缓存和工作内存，串行加载。另实测混合架构 IBM Granite 4.0 H Micro 官方 Q4，规格在 `weights.json`。InternLM3 8B 的发布页已核查，未运行该候选。教师权重不进入 Android 包。[Qwen 4B](https://huggingface.co/Qwen/Qwen3-4B-GGUF/tree/a9a60d009fa7ff9606305047c2bf77ac25dbec49) · [Qwen 8B](https://huggingface.co/Qwen/Qwen3-8B-GGUF/tree/6a569868d07d3bd59e8b97fb001bf8c0b254bb20) · [Granite](https://huggingface.co/ibm-granite/granite-4.0-h-micro-GGUF) · [InternLM](https://huggingface.co/internlm/internlm3-8b-instruct-gguf)

| 云端离线配置 | 通知 | JSON | 证据与结构有效 | 完整 | 原文引用 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen3-4B Q4 完整 Schema | 28 | 28 | 3 | 1 | 128/173 |
| Qwen3-4B Q5 完整 Schema | 4 | 4 | 2 | 2 | 21/22 |
| Qwen3-8B Q4 完整 Schema | 4 | 4 | 1 | 0 | 24/24 |
| Qwen3-4B Q5 简化 Schema · 同一开发子集 | 8 | 8 | 3 | 0 | 40/44 |
| Granite 4.0 H Micro Q4 简化 Schema · 同一开发子集 | 8 | 8 | 0 | 0 | 31/43 |

4B Q4 完整套件生成耗时 p50 约 155 秒、p95 约 432 秒，峰值进程 RSS 5.59 GiB。并发和入参长度影响不同试验的延迟。4B Q5 与 8B Q4 的 4 条完全相同。Qwen3-4B Q5 另外在独立集按固定哈希规则抽取的 66 条消息判断是否存在新增任务，答对 59/66，冻结 Unified 60/66，带轻量分类器的 Unified 62/66。该实验单独评价待办判别。现有结果未观察到足够的完整语言能力增益以开展蒸馏。[产品集教师原始生成](results/with-teachers.gz) · [开发回归原始生成](results/teacher-development.gz) · [单独待办判别](../next/results/teacher-triage.json)

复用归档中的 Schema、三条固定示例、原文校验和统一评分器。JSON 可解析与结构/证据校验分别统计。教师权限及历史目标通过同群和来源门禁。原始生成保存供逐条查看。执行间隔、并发和峰值 RSS 为云端观测，不反映手机工作负载。未启动蒸馏。

    p=native/intel-lab/unified
    PYTHONDONTWRITEBYTECODE=1 python "$p/prepare.py" /tmp/product.jsonl --fixture "$p/product/cases.tsv" --count 28
    PYTHONDONTWRITEBYTECODE=1 python "$p/prepare.py" /tmp/previous.jsonl
    TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs "$p/evaluate.mjs" /tmp/product.jsonl native/intel-lab/pretrained/results/diagnostics.json.gz "$R9_DEPLOYED" /tmp/baseline.gz /tmp/previous.jsonl
    PYTHONDONTWRITEBYTECODE=1 python "$p/product/teacher_cloud.py" qwen3-4b-q4 /path/to/Qwen3-4B-Q4_K_M.gguf /tmp/product.jsonl /tmp/qwen-q4.json --server /path/to/llama-server --parallel 8 --resume
    TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs "$p/compare-teacher.mjs" /tmp/baseline.gz /tmp/with-teachers.gz /tmp/qwen-q4.json
    python native/intel-lab/pretrained/report.py --combined /tmp/with-teachers.gz /tmp/teacher-review.html

为一条用户在 Lab 录入的虚构通知，导出专用 JSONL 后用上述同一教师入口加 `--input-single`，输出小 JSON 文件再导入 Lab；页面以输入指纹匹配结果。其他实时模型在浏览器本机运行。蒸馏模型区域保留为未训练状态。运行教师须有 Python 3.12、jsonschema 与已校验 llama-server。

## 独立 Android Lab

**HAIZ Unified Lab** 使用独立包名 `space.haiz.app.preview.unifiedlab`，直接启动可输入虚构通知的候选实验场。半马尔可夫头与验证器复用一遍 INT8 R9 编码，通过 Android 原生 ONNX Runtime 运行。候选和编辑评分均可逐条检查。产品包 `space.haiz.app.preview.unified` 可同时安装并用于来源、提醒、通知收件的独立实验。

云端 JDK 21、Android SDK 36 构建通过，10 项 Android 单元测试全部通过。APK 调试签名通过校验，ARM64 和 ARMv7。模型及验证器合计 **42,410,519 字节**。APK SHA-256 为 `298a029766c05469c6b8a748e5ed5f8b6ec5665fb924c190112928ca9b94c6bb`。Android 实际启动、延迟、内存、耗电和 vivo S10 收件测试尚未进行。[下载 APK](https://github.com/manyIwant/haiz-intelligence-weights/blob/3775c88/unified-semi-markov/android-lab/HAIZ-Unified-Lab.apk) · [签名、校验与必要权重清单](https://github.com/manyIwant/haiz-intelligence-weights/tree/3775c88/unified-semi-markov/android-lab)

在含本仓库依赖的研究工作区运行：

```sh
bash native/intel-lab/unified/product/build-lab-apk.sh "$LAB_MODEL_DIR" "$OUTPUT_DIR"
```

`LAB_MODEL_DIR` 使用资源分支的 [模型目录](https://github.com/manyIwant/haiz-intelligence-weights/tree/0a65d4a/unified-semi-markov/lab-bundle)。构建仅启用独立 debug 包名，产物与签名及校验清单写入指定目录。

**Lab 2112** 在选定事项后附加经核实的动作对象字段。包名和调试签名与前版相同，版本号为 2112，必要权重和验证器共 **42,742,296 字节**。APK SHA-256 为 `af3c40defa076281f1717066d8f50c7a2c7eb459d6692c542f7450336241bfba`。构建脚本使用含 `action-fields.onnx` 的新版模型目录。云端已通过浏览器离线回放、Android 构建与签名。手机上的表现仍待实测。[下载 Lab 2112](https://github.com/manyIwant/haiz-intelligence-weights/blob/dfd1969/unified-semi-markov/android-lab-2112/HAIZ-Unified-Lab.apk) · [新版模型目录](https://github.com/manyIwant/haiz-intelligence-weights/tree/dfd1969/unified-semi-markov/lab-bundle-2112)

**Lab 2113** 增加历史目标原文校正和可选的逐项科目录入。调试包 `space.haiz.app.preview.unifiedlab`，必要权重与验证器仍为 **42,742,296 字节**。APK SHA-256 为 `61ceae77963184f216d6d739fd9b06455a5012a15afdf1943dd324a998bfa032`。Cloud 构建、10 项 Android 单测、v2 调试签名以及 Chromium 阻断外网的 14 条历史回放均通过。用同一构建脚本并设置 `HAIZ_VERSION_CODE=2113`。Cloud 的 ADB 当前没有真机，启动、通知收件、延迟、内存和耗电仍待测。[下载 Lab 2113](https://github.com/manyIwant/haiz-intelligence-weights/blob/99ecda8/unified-semi-markov/android-lab-2113/HAIZ-Unified-Lab.apk) · [完整性和构建记录](https://github.com/manyIwant/haiz-intelligence-weights/tree/99ecda8/unified-semi-markov/android-lab-2113)
