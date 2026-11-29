# HAIZ Native 004 · Model comparison

Every number here was produced by `native/intel-lab` (`bench/run.mjs`), and the raw results are in `native/intel-lab/results/`. Nothing is simulated: a group that could not run is marked as not run.

## Samples

| Set | Size | How it was used |
|---|---:|---|
| dev | 165 | Used to write and tune Core v2 |
| test | 165 | Meant to be held out, but **looked at while tuning**, so its scores are optimistic |
| **blind** | 48 | Written and labelled on 2026-11-29 after Core v2 was frozen. Run once; no rule changed afterwards |

All messages are fictional campus notices and chat lines. There are no real students, teachers or groups. The gold answers are hand-written against a fixed "now": Friday 2026-11-27 20:00.

## Results

### Blind set (48): the most honest numbers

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
