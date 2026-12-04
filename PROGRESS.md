# 进度与恢复

- [PR #139](https://github.com/manyIwant/haiz/pull/139) 承接 #138，使用冻结 Unified、Core 历史校验开启及时间覆盖关闭的研究配置。正式引擎和发布渠道没有改动。
- 云端实测 Qwen3-4B Q4/Q5、Qwen3-8B Q4、Granite 4.0 H Micro Q4。未达到可靠迁移教师的标准。复盘 28 条产品诊断、旧开发子集和 66 条独立消息的任务判别。教师推理和训练均为云端 CPU。详见 [产品与教师报告](native/intel-lab/unified/product/README.md)。
- 冻结 300 个虚构语义情境，330 条消息。当前轻量分类对照完整 243/330，严格 236/330，召回 89.31%，高风险 19/330，额外事项占预测的 14.52%，旧 56 条保留原正确 44/44。验收指标尚有差距。[同口径结果](native/intel-lab/unified/next/README.md)
- R9 继续训练、仅回放对照、仅训练字段头、FP32/INT8、R10 直接替换与补字段、候选计划 Oracle、学习重排均有实际结果。基线、候选配方、前向输出和失败原因已经保存。
- 独立包已构建，有通知来源诊断和用户确认流程。vivo S10 的监听覆盖、实际延迟、后台稳定性和耗电等待真机测试。最佳可训练 checkpoint、Optimizer、Scheduler 和部署 ONNX 已按分卷持久保存。Release 附件上传返回 HTTP 401，使用私有资源仓库独立 Git 分支归档。[APK 和校验归档](https://github.com/manyIwant/haiz-intelligence-weights/tree/experiment/haiz-unified-product-artifacts/unified-product-r9)
- 扩大结构候选及轻量分类器使主评测达到 247/330 完整、239/330 严格，但召回下降到 88.97%。另冻结 32 条做前瞻确认，轻量分类器从 21/32 提升到 22/32，扩大候选未再提高。Lab 已接入轻量分类器浏览器本地对照。
- 条件与豁免最小语义对已用于实际续训。冻结 Encoder、只训练字段和语义角色头后，新 20 条专项仍为 9/20 完整，严格语义与审核负担均退步。继续定位事项级条件作用域、动作对象共现和无标点拆分；字段强化和候选重排都已实测，优先开发不同证据来源。开发数据用于参数和阈值选择，新冻结集用于核验。
