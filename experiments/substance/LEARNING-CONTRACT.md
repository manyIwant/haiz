# 学习对象契约 v1 · 海中智能 → 学习页

代码：`native/web/src/learning/contract.ts`（类型 + `accept()` 校验），测试：`native/web/tests/learning-contract.test.mjs`。

海中智能可以随意换模型、换管线；只要产出的对象能通过 `accept()`，学习页就能正确显示。App 的美术研发不需要等模型做完：演示数据（`learning/demo.ts`）用的就是同一个形状。

## 四种对象，对应学习闭环

| 闭环一步 | `kind` | 必填 |
|---|---|---|
| 课堂记录 | `note` | `body` |
| 知识整理 | `concept` | `statement`，可选 `formula`、`dependsOn` |
| 复习 | （错题本的纸条，不在契约里） | |
| 练习 | `practice` | `prompt`、`concepts`，可选 `answer` |
| 实验与交互理解 | `courseware` | `sim`（只能是 App 自带模拟器：`pendulum` / `field` / `lens`）、数字参数、一句操作提示 |

每个对象都带 `lesson`（学科、课题、日期、节次）、`origin`（`teacher` / `me` / `inferred`）、`confidence`（`sure` / `likely` / `unsure`）、`evidence`（指向原始照片的文字范围或图片区域）。

## App 无论生产者怎么说都会强制的规则

1. **推测的内容必须指得回原文。** `inferred` 且没有 `evidence` 的对象被拒绝。
2. **只有学生能把推测变成事实。** `inferred` 的对象进来时一律 `confirmed: false`，`sure` 会被降成 `likely`；学生点「留下」后才变成 `me`。
3. **课件不能带代码。** 只能点名 App 自带的模拟器并给数字参数。
4. **照片只存本机。** 依据里的图片引用不能是网址；整张照片不保存，只保留 ≤ 720 px 的缩略图（与错题本一致）。
5. **不认识的契约版本直接拒绝**，不猜。

## 学习页怎么显示

「这节课」工作台按课题分组，五步排成一行事实（数量 + 一个词）；空的一步写缺什么（「拍一张笔记」），不隐藏。推测的知识点用虚线和问号，并写「从你的笔记『增反减同』整理，可能，请核对」，旁边是「留下 / 不对」。

## 给海中智能线程的接入方式

```ts
import { receive } from "native/web/src/learning/store";
const refused = receive(objects, sources); // 返回被拒绝的原因列表
```

v1 把学生的「留下 / 不对」存在本机 localStorage；接入真实产出时，应改为存进身份数据（和信件、错题一起备份）。
