# Blind 4-B · Robustness to wording: results

**In one line.** Rules alone fully get 19 of 40 messages right; rules plus the HAIZ model get 20 of 40. The model fixes the chatter cases and removes some extras. The big losses come from Core, before the model is reached:
- messages written with spaces, slashes, emoji or no punctuation are not split (13 of the 20 failures);
- partial exemptions such as 「交过的不用再交」 are not understood (0 of 5).

Under the protocol, a correct model answer on a wrongly split message still counts as a failure. It is counted that way here.

## How it was run

- **Sealed before running.** The texts are verbatim from the owner's message (`intel-lab/samples/blind4b.mjs`), committed with sha256 `98e7d94a…2815` in commit 0c6ec62 before the first run. The seal is in `results/blind4b/seal.json`.
- **Nothing tuned.** The model is the frozen exp.3 file (sha256 `de567bf6…edf6`), with the thresholds from its `clause-model.json`. Core is at commit 23ee29c. No rule or parameter was changed.
- **One gold correction, disclosed.** After the first run I removed a "must be a deadline" flag I had added myself to B01's 「物理实验报告周五提交」. The owner's standard answer says only 「周五提交」. This changed B01-5 (rules only) from fail to pass.
- **Each message on its own.** For B05 the existing 大扫除 item (tomorrow 16:30) is preset every time.
- **Time base.** Blind 4-A has not reached this thread, so its time base could not be inherited. I used Monday 2026-11-30 20:00: 明天 is Tue 12-01 and 周五 is Fri 12-04.
- **Model path.** The app's own path was used: `engine.coreWithModel` with the bundled ONNX file, run by onnxruntime-web, then the relation engine.
- **What was recorded.** For every message: Core's clauses, the model's role and kind for each clause, both final readings, and the score. All of it is in `results/blind4b/run.json`. Runner: `intel-lab/ml/run-blind4b.mjs`.

## Metrics (scored on their own, not added to any main blind set)

| Metric | Core only | Core + model |
|---|---:|---:|
| Fully correct messages ("semantic consistency") | 19 / 40 | 20 / 40 |
| Item recall (gold units found, not merged) | 41 / 60 = 68.3 % | 42 / 60 = 70.0 % |
| Item precision (items that match a unit) | 41 / 47 = 87.2 % | 44 / 48 = 91.7 % |
| Multi-item messages fully split (B01, B02, B08) | 7 / 15 | 7 / 15 |
| ① standard punctuation | 6 / 8 | 6 / 8 |
| ② spaces instead of punctuation | 3 / 8 | 3 / 8 |
| ③ line breaks | 4 / 8 | 5 / 8 |
| ④ no punctuation at all | 3 / 8 | 3 / 8 |
| ⑤ casual symbols (+, ！！, /, ❗, emoji) | 3 / 8 | 3 / 8 |
| Date and time correct (on units found) | 35 / 41 | 34 / 42 |
| Negation and exemption (B04) | 0 / 5 | 0 / 5 |
| Chatter wrongly read as a task (B06) | 2 / 5 | **0 / 5** |
| Requirements wrongly split into tasks (B07) | 1 / 5 | 1 / 5 |
| Change handled correctly (B05: cancel linked and new item found) | 2 / 5 | 2 / 5 |

**Without punctuation, the drop is 6/8 → 3/8 for both systems (−37.5 points).** A merged item, where one item holds several tasks, counts toward precision but not toward recall. That is why recall is the honest number here.

Fully correct, by group:

| Group | Core only | Core + model |
|---|---:|---:|
| B01 | 1 | 0 |
| B02 | 2 | 2 |
| B03 | 5 | 5 |
| B04 | 0 | 0 |
| B05 | 2 | 2 |
| B06 | 3 | 5 |
| B07 | 4 | 4 |
| B08 | 2 | 2 |

## Every failure, with its cause (Core + model, the whole engine)

| Message | What the student would see | Cause |
|---|---|---|
| B01-1 「…练习册、英语报纸，…」 | Brings only 数学练习册; 「英语报纸」 is a separate homework item with no date | **Core** keeps the 「英语报纸」 clause but does not add it as a second material. **Model role:** reads 「英语报纸」 as a new item (0.99), not a detail. **Model kind:** homework. |
| B01-2 (spaces) | One homework item holding everything, dated tomorrow | **Core split:** spaces are not separators |
| B01-3 (line breaks) | Same as B01-1 | Same as B01-1 |
| B01-4 (no punctuation) | One merged homework item | **Core split** |
| B01-5 「…+英语报纸！！…」 | Correct split, but the bring item is labelled homework | **Model kind:** bring → homework (0.97). Core alone got it right. |
| B02-2 (spaces) | One merged item | **Core split** |
| B02-4 (no punctuation) | One merged item | **Core split** |
| B02-5 (slashes) | One merged item | **Core split:** "/" is not a separator |
| B04-1 | One item, 「无需重复提交」, with the *exempt* group as its audience | **Core rule:** 「无需重复提交」 is not read as an exemption. **Model role:** says exempt (1.00), but the model may not turn a rules task into an exemption (a design limit). It also attaches 「其余同学周五前交齐」 to that wrong item. |
| B04-2 (spaces) | One item with a broken title | **Core split** and **Core exemption rule** |
| B04-3 | Three items: 实验报告 / 交过的不用管 / 没交的交齐 | **Core exemption rule** (「不用管」). **Model role:** 「实验报告」 as a new item, 「交过的不用管」 as amend (0.60), which cannot override a task. |
| B04-4 (no punctuation) | Only an exemption; the task for those who haven't handed in is lost | **Core split** |
| B04-5 | 「实验报告交过的不用，交」 as a task, plus 「剩下的交」 as a second task | **Core exemption rule** (「不用再交哈」) |
| B05-2 「明天不大扫除了 改成…」 | A *reschedule* of 大扫除 to 第四节; no 班会 item | **Core split** (space). **Core change type:** 「不…了」 is read as reschedule, not cancel. The link to 大扫除 is right. |
| B05-4 (no punctuation) | Cancel is right; 班会 is lost | **Core split** |
| B05-5 「大扫除取消❗明天…」 | Cancel is right; 班会 is lost | **Core split:** ❗ is not a separator |
| B07-3 (line breaks) | 研究性学习报告 with no date, plus a stray task 「封面写组员名字」 | **Core** reads the line without a verb as filler and 「封面写组员名字」 as a task. **Model** recovers the report item (0.99), but 「周五交」 as a detail does not carry its date. 「封面写组员名字」 as amend (0.61) cannot override a task. |
| B08-2 (spaces) | One item 「校 中午12点前交…」 at 07:20 | **Core split.** **Time parsing:** 「7点20到校」 is read as the time 「7点20到」, so the item title loses 「到」. |
| B08-4 (no punctuation) | Same, labelled event | **Core split**, **time parsing**, and **model kind** (event) |
| B08-5 (slashes) | Same | **Core split** and **time parsing** |

Counted by cause. One message can have several causes.

| Cause | Messages |
|---|---:|
| Core splitting | 13 |
| Core exemption rule | 4 |
| Core dropping an attached material | 2 |
| Core change type | 1 |
| Time parsing (「X点Y到…」) | 3 |
| Model role, including model answers the rules gate blocks | 4 (B01-1, B01-3, B04-1, B04-3), plus B07-3 partly |
| Model kind | 4 (B01-1, B01-3, B01-5, B08-4) |
| Links to existing items | 0 (when Core produced the change, it linked to 大扫除 5 of 5 times) |
| Final validation | 0 (no rejection in this path) |

Where the model helped:
- B06-3 and B06-5: chatter that the rules made into exam items;
- B04-1: one extra fewer;
- B07-3: found the report item the rules missed.

Where it hurt:
- B01-1 and B01-3: an extra item;
- B01-5 and B08-4: a wrong kind.

## What this says (no change has been made against this set)

1. **The biggest problem is Core's splitting, not the model.** Core only splits on punctuation and line breaks. Real group messages separate tasks with spaces, 「/」, emoji or nothing at all. The model reads a pair of clauses, so it never sees the boundary inside a merged clause. The fix belongs before the model:
   - a boundary detector that proposes cuts inside a long clause, at a new subject, a new time, or a new verb after an object;
   - the model then decides whether each cut is real.
2. **Exemptions need their own handling.** That means Core patterns for group + 「不用/无需/不用管/不用再…」 + remainder (「其余/没交的/剩下的」), and letting a confident `exempt` from the model override a task.
3. **Attach and kind on bare noun clauses.** 「英语报纸」 after 「明天带…」 should become a second material of the bring item. Today the rules drop it and the model makes it a new item. This needs training data of that shape.
4. **The time parser eats 「到」 in 「7点20到校」.**

These are next-round fixes. Under protocol rule 6 they have not been made for this set, and once made they must be measured on a different set.
