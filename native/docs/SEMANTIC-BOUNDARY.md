# HAIZ Intelligence · Semantic Boundary (round 5)

**In one line.** The clause model now has a third head. It reads the whole message and says where each new unit starts, so splitting no longer depends only on punctuation, spaces and line breaks. Joint splitting (Core's rules plus the model) is shipped in experimental build 4 (1.9.0-native.004-exp.4, versionCode 2115).

On the new boundary set, split F1 goes from 14.5 to 51.2 and item recall from 52.5 % to 59 %. Fully correct messages barely move, from 33/60 to 35/60. On challenge set 4-A, used now as a regression set only, the score goes from 10/32 to 16/32. 4-B is unchanged at 20/40. The model is 3.8 MB, up from 3.6 MB.

## What changed

**Model.** It is the same encoder (minirbt-h256 cut to 2 layers, 8,148-token vocabulary, INT8), now with three heads:
- **role** and **kind:** as before, read from "previous clause [SEP] clause";
- **boundary:** reads the whole message as one sequence of up to 128 tokens, and gives each token P(a new unit starts here). Longer messages are read in overlapping windows.

Training and distillation:
- The model is distilled from RBT3 on the role and kind heads (T = 2, α = 0.5).
- The boundary head uses hard labels.
- Training code is `intel-lab/ml/train_r5.py`.
- The CI workflow is `.github/workflows/haiz-ml-r5.yml`.
- Model files are on the prerelease `haiz-intel-clause-r5b`. This is a lab release, not an app release.

**Training data for boundaries.** The data comes from `intel-lab/samples/boundary5.mjs`:
- 9,000 generated messages, plus the earlier hand-written messages rewritten in other styles.
- Seven ways of writing:
  - original punctuation;
  - no separators at all;
  - spaces only;
  - one unit per line;
  - slashes;
  - symbols and emoji (`+`, `！！`, `❗`, `😂`, `～`);
  - a mix.
- Also: English mixed in (quiz, ddl, PPT, pre), colloquial tails (哈, 啊, 嗷), and spaces or line wraps inside a unit, which are not boundaries.

**Tokenizer.** The app now uses a tokenizer that is exactly BERT's, with character offsets. It has 0 mismatches against the training tokenizer over 28,174 clause pairs and whole messages, and this is checked in CI.

**Core** (`core.ts`, `engine.ts`):
- `resplit()` takes Core's clauses and adds a split where P(boundary) ≥ tBoundary (0.8, chosen on validation messages). It merges clauses that Core split only at a line break when P < 0.15.
- A split never cuts inside a run of letters or digits, and never leaves a piece shorter than 2 characters.
- The boundary separators are trimmed: `/`, `+`, emoji, `！！`.
- **Safe exemption.** A clause the rules read as a new task becomes an exemption only when all of these hold:
  - the model says exempt with p ≥ 0.8;
  - the clause has a let-off word (不用, 无需, 免, 可以不…);
  - it says who is let off (…过的, …的同学, …队);
  - it has no question, rumour or condition (吗, 听说, 可能, 要是, 如果…);
  - there is an item before it to attach to.
- **「7点20到校」.** The title no longer drops 到 in 到校, 到班 or 到齐.

## Three ways to cut a message, compared

The comparison is run on the sealed Boundary-N set: 60 messages, 42 of them with more than one unit. The pipeline is the whole engine, and the base time is Sun 2026-11-29 20:00. The model is student-L2-kd, sha256 `02a17988…dc3f`.

| Route | Split F1 | Messages split exactly | Item recall | Item precision | Fully correct | Item kind | Latency p50 / p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Rules only (no model) | 14.5 | 21/60 | 52.5 % | 69.6 % | 33/60 | 27/43 | 0.1 / 1.1 ms |
| Rules + role model (the exp.3 way) | 14.5 | 21/60 | 49.2 % | 66.7 % | 34/60 | 35/42 | 2.3 / 4.1 ms |
| Boundary model alone | 51.8 | 27/60 | 59.0 % | 70.6 % | 34/60 | 41/49 | 4.6 / 7.9 ms |
| **Joint (rules + boundary model), shipped** | 51.2 | **28/60** | **59.0 %** | **72.0 %** | **35/60** | 41/49 | 4.8 / 8.1 ms |

The same results on the 45 messages that share no 6-character run with any training text:

| Route | Fully correct | Item recall | Split exactly |
|---|---:|---:|---:|
| Rules only | 24/45 | 24/48 | 16/45 |
| Rules + role model | 24/45 | 21/48 | 16/45 |
| Boundary model alone | 27/45 | 28/48 | 20/45 |
| Joint | 28/45 | 28/48 | 21/45 |

Notes on the tables:
- **Item recall** counts items found that are not merged with another. **Fully correct** means every item was found once, with no extras, no merged items and no swallowed "nothing to do" units.
- **Latency** was measured in Node with onnxruntime-web, 1 thread, for the whole engine per message. The boundary head alone is 1.8 ms p50 there, and 0.23 ms p50 in Python ORT on CI. On-phone numbers come from the one-tap device test, which now times the boundary head too.
- **Size.** Every route uses the same 3.80 MB file (3.60 MB in exp.3). The boundary head adds 514 parameters.
- **Memory.** Loading the model costs the same as exp.3; on-phone PSS comes from the one-tap device test. Node's RSS, 330 MB, includes the test harness and is not an app figure.
- **Recall vs precision.** The boundary model splits more units out, but it still misses many boundaries: split recall is 41 %, precision 68 %. That is why fully correct messages move by only 2.

**The other student (L2-hard)** splits better on Boundary-N: F1 60.9, recall 67.2 %, fully correct 35/60. But it scores 4-B 16/40 and 4-A 10/32, so it is not shipped.

**The RBT3 teacher** has boundary F1 64.8 on the hand-written validation messages, against 58.6 for the student. It is 38 MB, so it stays a teacher.

## Regression: challenge sets 4-A and 4-B

These are rules + model, scored as in `BLIND4A.md`.

| | exp.3 (frozen) | exp.4 joint | exp.4 model-only split |
|---|---:|---:|---:|
| 4-A (32 cases) | 10 | **16** | 15 |
| 4-B time-base rerun, corrected scoring (40) | 20 | 20 | 19 |

## Honesty notes

- **Run 1 was trained on copied phrases.** In run 1 of this round, the generator held about twenty short phrases copied from 4-A and 4-B, such as 「补一下哈」, 「两个不是一回事」, 「书包先放教室」 and 「必修一前两章」. That model scored 18/32 on 4-A, but that score does not count.
- **Run 2 is what ships.** Run 2 replaced those phrases with new wording. `intel-lab/ml/overlap.mjs` now fails the build if the round-5 generator shares any run of 6 characters with 4-A or 4-B. Run 1's results are kept in `intel-lab/results/r5/*-run1.*`.
- **Boundary-N is not an independent blind set.** I wrote it in this thread before training and sealed it (`results/boundary-new-seal.json`, sha256 `bbd513e8…640a`). But the same author wrote the generator.
- **Boundary-N overlaps older training data.** 15 of its 60 messages share a 6-character run with training text, mostly the older hand-written sets: 「请假的同学不用参加」, 「带户口本复印件」 and similar. The table above also gives the scores without those 15.
- **Nothing was tuned on Boundary-N, 4-A or 4-B.** The thresholds come from validation messages and the spent sets.
- **4-B also overlaps older data.** 20 of its 40 messages share a 6-character run with older training data, from the round-3 and round-4 sets.
- **An independent test set is still needed.** The collection page for outside authors is ready.

## What is still wrong (seen on regression sets, not fixed against them)

- **Over-splitting** of a clause like 「之前纸质版签过字的就不用填电子版了哈」. 4-A A27 went from pass to fail.
- **4-A changes.** 4-A now passes A02, A03, A05, A06, A10, A12 and A22, and fails A27. Some unpunctuated lists still go unsplit: A09's three subjects, A13 and A15.
- **4-A failures with nothing to do with splitting:**
  - the 「要是…估计」 conditional (A21);
  - history linking across messages (A25, A26, A28, A30, A31, A32);
  - 「体育课室内」 not read as a change (A07).
- **4-B changes.** 4-B gains B02-5, B05-4 and B05-5, and loses B02-3, B07-2 and B08-3.
- **Boundary recall on real hand-written messages is about 62 %, and about 99.9 % on generated ones.** The generated data is too regular. More varied real wording would help more than a bigger model.
