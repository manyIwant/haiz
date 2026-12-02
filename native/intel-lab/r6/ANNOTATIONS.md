# R6 校园消息标注协议

数据版本为 `r6-v1`。训练脚本接收 UTF-8 JSONL。每行是一条完整消息，保留原始标点、空格、换行和 Emoji。偏移采用 JavaScript UTF-16，采用半开区间 `[s,e)`。在 Python 中先使用 `utf-16-le` 做偏移映射，再取 Unicode 字符。首个语义单元的起点用于角色、类型标注，边界评分从第二个单元开始。缺失字段省略。

| 字段 | 含义 |
| --- | --- |
| `id`, `group` | 写法标识与基础语义组标识 |
| `text`, `units` | 原样消息与按原文顺序排列的语义单元 |
| `split`, `style`, `source`, `difficulty` | 数据分区、写法、来源和难例类别 |
| `units[].s/e`, `role`, `kind` | 原文范围、角色和可选的事项类型 |
| `units[].timeStart` | 需要核验的本地具体时间。明确应保持待定时填 `null` |
| `units[].fields` | 需要精确匹配的字段证据，包含字段标签和原文字面。可用 `s/e` 保存成文时确定的范围 |
| `units[].target` | 涉及历史变更时，可选的目标事项 ID |
| `at`, `events` | 评分时间基准与可引用事项。历史中只放作者明确给定的事实 |
| `alternativeUnits` | 已在评估前认可的替代标注。外部评分器保存采用的标注序号 |
| `units[].parent`, `audience`, `condition`, `uncertain`, `speaker`, `expectedState` | 可选关系、受众、条件、语气、来源角色和预期状态。R6 文件评分覆盖其中显式声明的字段、角色与目标 |
| `units[].tokens` | 可选的 Token 标注，需注明 tokenizer 版本并保留原文跨度。R6 训练从字符偏移计算标签 |

- `item` 表示独立事项。可用类型为 `homework`、`exam`、`deadline`、`bring`、`event`、`notice`。
- `attach` 表示已出现事项的要求、时间范围、接收人或步骤。独立切分便于诊断，评分将其提升为独立事项记为错误。
- `none` 包括闲聊、仅供参考、玩笑、传闻和未确定的安排。
- `exempt` 表示对一个人群或已完成者的豁免。`cancel`、`retract`、`reschedule`、`amend` 是取消、撤回、改期和补充。语气存疑时保留不确定性。历史变更只生成待确认建议。
- 同语义的改写归入同一 `group` 和分区。混排、错字、缩写可能改变实际语义，标注前需要读完整句子。无法判定的归属可使用替代标注并记录理由。

`hand-v1.json` 用 `id|片段#标签|片段#标签` 存储可复查的虚构原稿。生成器添加分隔符后计算 UTF-16 偏移。R5 的合成及手写资源保留原始来源。训练和开发数据均为虚构校园通知。

## 外部留盲

独立作者保留原稿，按此协议独立标注并给出文件 SHA-256。冻结参与路线、模型、阈值和评分实现后接收文件。运行时记录模型和语料哈希，保持证据与历史状态的输入可追溯。评估时同一基础语义的变体以组为单位报告；替代标注以题目为单位确定，严禁事后为某个模型新增。

在仓库根目录运行，下例使用学校所在的 Asia/Shanghai 时区。

```sh
TZ=Asia/Shanghai node --import ./native/web/tests/register.mjs \
  native/intel-lab/r6/external.mjs /path/to/sealed.jsonl <sha256> /tmp/haiz-external.json
```

R6 留出集由研发作者撰写。旧 Blind 1–4、Boundary-N 的研究样本已进入开发视野，相关来源和交叉审计记录见实验报告。
