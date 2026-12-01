# HAIZ Native 004 · Model comparison

Every number here was produced by `native/intel-lab` (`bench/run.mjs`), and the raw results are in `native/intel-lab/results/`. Nothing is simulated: a group that could not run is marked as not run.

## Round 3: HAIZ's own clause models

See `ML-RESEARCH.md`. On blind set 3 (80 messages, sealed first, run once), Core v2.1 plus a fine-tuned Chinese encoder beat the rules alone:

| | Precision | Recall | Irrelevant F1 |
|---|---:|---:|---:|
| Rules alone | 78.9 | 83.3 | 78.9 |
| + 3.3 MB RoBERTa L2-H128 | 84.5 | 90.7 | 92.3 |
| + 38.7 MB RBT3 | 87.7 | 92.6 | 95.0 |

## Round 2 (Core v2.1, MNN analysis, a small classifier)

### Blind set 2: the only number to quote

60 new messages (`samples/blind2.mjs`), written and labelled before any round-2 rule change and sealed: sha256 `13218cb2…d3b495`, sealed 2026-11-29 07:00 UTC (`results/blind2.seal.json`). The rules were then tuned on dev and on blind set 1 (now spent), frozen in commit `3a47eb6`, and blind set 2 was run **once**. Nothing changed after that run.

| Group | Precision | Recall | Kind | Multi-item | Time | Irrelevant F1 | Change op | Change link |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A · Native 003 rules | 70.0 | 58.3 | 64.3 | 0 / 9 | 68.0 | 47.1 | 0 | — |
| B · Core v2 (round 1, frozen) | 70.6 | 75.0 | 69.4 | 4 / 9 | 80.6 | 69.0 | 50.0 | 81.8 |
| **B · Core v2.1 (round 2)** | **78.4** | **83.3** | 70.0 | 4 / 9 | 80.0 | **82.8** | **62.5** | **100** |

Raw results: `results/blind2-AB-core20.json`, `results/blind2-B-core21.json`.

For contrast, the sets the rules were tuned on now read: dev P 100 / R 99.3, test P 97.9 / R 100, blind set 1 P 94.4 / R 97.1. **Those numbers are tuned, not measured.** The gap down to 78 / 83 on blind set 2 is the honest size of the overfit.

**What round 2 changed** (`intel/core.ts`, each with a unit test in `tests/intel.test.mjs`):

- **Multi-item lists.** 「今晚作业：数学卷子一张，物理导学案第12页，英语背单词」 is split into one item per subject. 「考完交实验册」 after an exam becomes its own item, due at the exam.
- **Negation and uncertainty.** 「这周末没有作业」「期末考试时间还没定」「听说下周可能要月考」 are dropped. 「照常进行」 is information, not a task.
- **Notices with no task verb.** 「住校生周日七点前返校」「七点二十到校」「这周六补周三的课」「下周一开始午休时间改为…」 are items.
- **A new thing plus a cancellation.** In 「大扫除取消，改成周二下午开年级大会」 the cancellation links to 大扫除, and the meeting becomes a new item. A change can no longer point at an item said later in the same message.
- **Follow-ups across messages.** A short message such as 「补充一下：实验报告要手写」「刚才说的作文，记得写上名字」「作文字数800字以上」 becomes an amend proposal on the arrangement it names. A new task in the same breath (「另外周一带量角器」) stays a new item.
- **Noise.** Salutations (「各位同学：」), 「组长统一交给学习委员」, 「提前15分钟到场」 and 「考场安排见附件」 attach to their item instead of becoming items.

**Where blind set 2 says Core v2.1 is still weak** (read after the single run, not fixed; it goes to a new blind set 3):

- **Negation phrased as a change.** 「本周六不补课」 and 「这次周测不用带计算器」 became items.
- **No-verb notices with a tail.** 「住宿生周日18:30前返校签到」, 「篮球队在体育馆集训」 and 「在礼堂看电影」 were dropped, because 集训 and 看电影 are not in the vocabulary.
- **Change kinds.**
  - 「上一条通知作废」 read as a cancel, but it is a retraction.
  - 「已经报名的同学这次不用再填表」 read as an amend, but it is an exemption.
  - 「化学小测推迟一周」 has a relative shift that Core cannot resolve.
  - 「家长会时间改为下午三点」 got the wrong day: it keeps the original day, and Core put it on today.
- **Bare follow-ups.** 「记得写上班级和姓名」 and 「测验范围是第三、四章」 name no arrangement, so nothing could be linked. Requirements such as 「交的时候按学号排好」 still become extra items.
- **Kind accuracy** stays at 70 %.

### Why MNN-Pocket-0.3B returned empty answers

Four causes, three of them on our side:

1. **The runner.** pymnn's `response()` takes only a string. Our first runner passed a message list; pymnn rejected it, and the fallback sent one raw concatenated string with no chat template.
2. **A Qwen3-only switch.** `/no_think` was left in the prompt for a model that does not know it.
3. **The prompt.** It was a long JSON schema whose **last example was the empty answer** `{"items":[],"changes":[]}`.
4. **The model itself.** It has no zero-shot competence on this task.

Same 141 test-split messages, greedy decoding, runner fixed (`mnn/variants.py`, scored by `mnn/score.py`, raw output in `results/mnn-pocket-variants.json`):

| Variant | What the model must write | Precision | Recall | Irrelevant F1 | Empty answers | Copied the example | p50 |
|---|---|---:|---:|---:|---:|---:|---:|
| V0 original JSON prompt, fixed runner | full JSON | 62.5 | 3.5 | 23.4 | 133 / 141 | 0 | 873 ms |
| V1 one line per item, `类型\|事项\|时间原文`, two examples | 3 short fields | 37.7 | 54.9 | 5.9 | 13 / 141 | 58 | 576 ms |
| V2 yes/no 「是否要求学生做事」 | one character | — | 100 (task recall) | chatter caught 1 / 21 | — | — | 224 ms |

- A simpler output moves the model from "always empty" to "copies the example": 计算器 and 数学测验 came straight from the few-shot lines 58 times.
- As a classifier, it says 是 to 140 of 141 messages.
- **Prompting does not rescue a 0.3B model here.** Core v2 on the same messages: P 91.5 / R 90.2.

### Qwen3-0.6B under MNN

- With `precision: normal`, it still writes "!!!!" on this x86 runner.
- With `memory: normal`, it crashes on load (segfault).
- The fault is in the int4 x86 path, not in the model.
- The same weights through ONNX Runtime did answer (group D below), worse than Core.
- Judging MNN needs the phone's ARM backend.

### A small dedicated classifier

Task-or-chatter is the one decision where a learned model could add something, so this was tried at the smallest scale: a character 1–3-gram logistic regression.

- **Size:** 4,637 features, about 18 KB of weights.
- **Training:** dev + test only (`mnn/classifier.py`, `results/classifier-charlr.json`).

| | Accuracy, blind 1 | Accuracy, blind 2 | Irrelevant F1, blind 2 |
|---|---:|---:|---:|
| Core v2.1 rules | 95.8 | 91.7 | 82.8 |
| char-gram classifier | 95.8 | 91.7 | 80.0 |

- **It ties with Core, but makes different mistakes.** It misses negation (「不补课」「还没出来」「还不确定」). Core misses verbless notices.
- **A combination looks promising, but cannot be scored on blind set 2.** That set has now been looked at, so it goes to blind set 3.

### Fine-tuning: the path that is left

The evidence points one way:

- the 0.3B–0.6B models fail at zero-shot and few-shot;
- a tiny classifier already matches the rules on the hard yes/no decision.

The next model step is **task-specific training, not a larger general model**. In order:

1. **Grow the labelled set.** 378 messages now; aim for about 2,000, written in the style of the sealed sets.
2. **Fine-tune a small Chinese encoder** as a classifier and span tagger, and quantize it to INT8 under ONNX Runtime, which the app already has. Candidates:
   - RBT3 / TinyBERT-zh, about 15 MB;
   - the UIE-nano backbone we already ship tooling for.
3. **LoRA on Pocket-0.3B** with the line format V1 (MNN has `create_lora` / `apply_lora`). Only if step 2 leaves a gap.
4. **Gate every step on blind set 3**, written before training.

None of this is in the app. Core v2.1 stays the default engine.

## Samples

| Set | Size | How it was used |
|---|---:|---|
| dev | 165 | Used to write and tune Core v2 |
| test | 165 | Meant to be held out, but **looked at while tuning**, so its scores are optimistic |
| **blind** | 48 | Written and labelled on 2026-11-29 after Core v2 was frozen. Run once; no rule changed afterwards |

All messages are fictional campus notices and chat lines. There are no real students, teachers or groups. The gold answers are hand-written against a fixed "now": Friday 2026-11-27 20:00.

## Results

### Blind set 1 (48): round 1 numbers (this set is now spent)

| Group | Precision | Recall | Kind | Multi-item split | Time | Irrelevant F1 | Change op / link | p50 latency |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A · Native 003 rules | 74.1 | 57.1 | 50.0 | 0 / 6 | 88.9 | 62.9 | 0 / — | 0.1 ms |
| **B · Core v2 rules + relation engine** | **77.8** | **80.0** | **89.3** | **2 / 6** | 84.6 | **78.6** | **80 / 100** | 0.3 ms |
| C · Core + Lite on every message (UIE-nano INT8, 17.1 MB) | 77.8 | 80.0 | 89.3 | 2 / 6 | 84.6 | 78.6 | 80 / 100 | 8.5 ms |
| E · hybrid routing (Lite when Core asks) | 77.8 | 80.0 | 89.3 | 2 / 6 | 84.6 | 78.6 | 80 / 100 | 0.2 ms (p95 9.1) |

### Test split (165): optimistic, kept for comparison with earlier runs

| Group | Precision | Recall | Multi-item split | Time | Fabricated | Change link | p50 | Peak RSS |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A · Native 003 rules | 83.5 | 67.1 | 0 | 91.3 | | — | 0.1 ms | |
| B · Core v2 | 91.5 | 90.2 | 37.5 | 96.5 | 0 | 100 | 0.3 ms | |
| C/E · Core + Lite | 91.5 | 90.2 | 37.5 | 96.5 | 0 | 100 | 8–10 ms | ≈ 165 MB |
| D · Qwen3-0.6B ONNX q4 alone, validated (60 samples, CI CPU) | 70.9 | 88.6 | 0 | 0 | 9.8 | 0 | 13.3 s | 3.7 GB |

D's time accuracy is 0 because every date it produced was wrong. The validator removed the bad dates (fabricated time rate 0), so no wrong date reached the student. D also called chatter like "辛苦了" and "晚霞" tasks: irrelevant F1 was 28.6.

### MNN (Qwen3-0.6B and MNN-Pocket-0.3B)

Both models ran under pymnn 3.6.2 on a 4-core x86 CI runner, CPU only, 4 threads, over 168 prompts: the test split plus the change cases.

| Model | Weights | Wall time / message | Peak RSS | Valid JSON | Precision / recall (alone, validated) |
|---|---:|---:|---:|---:|---|
| MNN-Pocket-0.3B | 171 MB | ≈ 1.1 s | 341 MB | 98.8 % | **0 / 0** |
| Qwen3-0.6B (MNN int4) | 414 MB | ≈ 8.3 s | 886 MB | 0 % | not scorable |

- **Pocket-0.3B** produced well-formed JSON, but almost always the empty answer `{"items":[],"changes":[]}`. When it did write an item, it copied the schema text: kind `"homework|exam|event|deadline|bring|notice"`, plus an invented place "校园". The validator rejected all of it, so it found nothing.
- **Qwen3-0.6B MNN** produced a run of "!" for every prompt until the 320-token limit. That is a numerical failure of this runtime/config on x86 (the official config sets `precision: low`), not a wrong answer. It needs a re-run with normal precision, or on the phone's ARM backend, before it says anything about the model. The same model through ONNX Runtime (group D above) did produce answers, and they were worse than Core.
- Hybrid group E with either model scored exactly as Core alone (P 91.5 / R 90.2 on test), because Core's answer stood whenever the model added nothing valid.

Conclusion: neither MNN model is ready to ship as the Deep pack. The 0.3B model is fast enough for a phone, but it does not understand the task without fine-tuning.

## What this means

1. **Core v2 is the engine.** On the blind set it recalls 80 % of tasks against 57 % for the Native 003 rules. It classifies kind correctly 89 % of the time against 50 %, it tells chatter from tasks much better, and it links every change it finds to the right item. It runs in under a millisecond, with no download.
2. **Lite (UIE) changed no scored result on any sample**, in either set. It sometimes fills an empty field that the gold does not score. It is measured, packaged and wired (`services/lite.ts`), but not offered for download, because 17 MB for no measured gain is a bad trade.
3. **A 0.6B language model is not good enough and not fast enough.** Here is what it would cost on a phone:
   - 13 s per message on a 4-core desktop CPU, and slower on the phone;
   - 3.7 GB of memory;
   - wrong dates;
   - chatter treated as tasks.

   The validator kept it from doing harm, but it adds nothing Core does not already do. The Deep tier stays listed as unavailable, with this explanation shown in the app.
4. **The blind set shows where Core is weak.** These are the next rule work, to be measured on a new blind set (this one is now spent):
   - **Multi-item lists without explicit separators.** In "今晚作业：数学卷子一张，物理导学案第12页，英语背单词" the second item is missed, and so is "考完交实验册".
   - **Notices with no task verb.** "住校生周日晚上七点前返校" and "下周一开始午休时间改为…" were treated as information rather than items.
   - **Negative and uncertain statements.** "这周末没有作业" and "期末考试时间还没定" became items. They should be dropped.
   - **A new thing plus a cancellation in one message.** In "大扫除取消，改成周二下午开年级大会" the cancellation was found but the new meeting was missed.
   - **Over-splitting long teacher notices.** The salutation "各位同学：本周日…" became an extra item.

   Some of the "extras" are arguable: "每组准备一个五分钟的小品" is a real task the gold did not list. The strict gold counts them as errors anyway.

## Licenses

| Model | License | Source |
|---|---|---|
| PP-OCRv4 mobile det/rec | Apache-2.0 | PaddleOCR, converted with paddle2onnx in CI |
| UIE-nano / micro | Apache-2.0 | PaddleNLP, exported and INT8-quantized in CI (`fold_quantize.py`) |
| Qwen3-0.6B | Apache-2.0 | Qwen; ONNX by onnx-community, MNN by taobao-mnn |
| MNN-Pocket-0.3B | Apache-2.0 | taobao-mnn |
| ONNX Runtime 1.24.3 | MIT | Microsoft (Maven Central, npm) |
