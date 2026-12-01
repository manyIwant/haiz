# HAIZ Native 004 · Round 3: HAIZ's own clause models

**Result on a fresh blind set, run once:** Core's rules with a small fine-tuned Chinese encoder find more of the real tasks and drop more of the chatter than the rules alone.

- Precision: 78.9 → 84.5 with a 3.3 MB model, 87.7 with a 38.7 MB model.
- Recall: 83.3 → 90.7 and 92.6.
- Irrelevant-message F1: 78.9 → 92.3 and 95.0.

Everything is free, offline and runs on the CPU. No commercial API is involved.

## What the models do

Core splits a message into clauses. A clause model reads one clause, plus the clause before it, and gives it a role:

| Role | Meaning |
|---|---|
| item | a new thing to do (an item boundary) |
| attach | a detail of the item before (recipient, place, requirement, a check) |
| none | nothing to do (chatter, negation, undecided, information, greeting) |
| reschedule / cancel / retract / amend / exempt | a change to something already on the list |

So one model covers four of the tasks you named: item boundaries, splitting several tasks, change type, and context (by reading the previous clause).

**How it combines with the rules** (`core.ts`, `mlRole`). The rules stay in charge. The model can overrule them in four narrow places, and only when it is confident:

1. a "task" the model reads as nothing to do;
2. a "filler" the model reads as an item;
3. a change whose kind the model reads differently;
4. a task the model reads as a detail of the item before it.

The confidence thresholds were chosen on the spent sets only (`ml/tune-light.mjs`) and frozen in `ml/ci.json` before blind set 3 ran. Linking a change to the right item stays with the relation engine (100 % on every set).

## Data

- **Blind set 3:** 80 new messages (`samples/blind3.mjs`), written and labelled first. Sealed with sha256 `708b0819…5154` at 09:03 UTC (`results/blind3.seal.json`), before any training data, model or threshold existed.
- **Training data:** 6,104 labelled clauses (`ml/export-data.mjs`):
  - **Hand-written:** about 230 messages (`samples/hand3.mjs`), clause-labelled from scenarios other than blind set 3. 80 % train, 20 % validation.
  - **Aligned:** the spent sets (dev, test, blind 1), with clause roles derived from their message-level gold.
  - **Blind set 2:** aligned the same way and held out as the realistic validation set.
  - **Templates:** 2,400 generated messages over campus vocabulary (`samples/train3.mjs`).

## Results

### Blind set 3: 80 messages, one run, nothing changed afterwards

Raw results are in `results/blind3/blind3-final.json`.

| System | Size (INT8) | Precision | Recall | Irrelevant F1 | Multi-item | Change kind | Item kind | Change link |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| B · Core v2.1 rules | 0 | 78.9 | 83.3 | 78.9 | 5 / 10 | 75 | 88.9 | 100 |
| F · + light char-gram model | 64 KB | 79.0 | 90.7 | 83.3 | 7 / 10 | 75 | 81.6 | 100 |
| G · + RoBERTa L2-H128 (uer) | **3.3 MB** | 84.5 | 90.7 | 92.3 | 7 / 10 | 80 | 79.6 | 100 |
| G · + RoBERTa L4-H256 (uer) | 9.0 MB | 83.3 | 92.6 | 89.5 | **8 / 10** | 80 | 80.0 | 100 |
| G · + TinyBERT 4L zh (huawei-noah) | 11.6 MB | 82.8 | 88.9 | 89.5 | 6 / 10 | 80 | 79.2 | 100 |
| G · + RBT3 (hfl) | 38.7 MB | **87.7** | **92.6** | **95.0** | 7 / 10 | 80 | 78.0 | 100 |

### The models themselves

All numbers come from a CI x86 CPU, ONNX Runtime with 1 thread. **They are not phone measurements.**

| Model | Parameters | INT8 file | Latency per clause, p50 / p95 | Clause accuracy, blind 2 (aligned) | Training time on CI |
|---|---:|---:|---:|---:|---:|
| light char-gram softmax | 65 K | 64 KB | ≪ 0.1 ms (TypeScript) | 77 | 3.5 min (numpy) |
| RoBERTa L2-H128 | 3.2 M | 3.3 MB | 0.17 / 0.24 ms | 82 | 1.3 min |
| RoBERTa L4-H256 | 8.8 M | 9.0 MB | 1.0 / 1.5 ms | 86 | 6 min |
| TinyBERT 4L zh | 11.4 M | 11.6 MB | 0.7 / 1.0 ms | 81 | 4–6 min |
| RBT3 | 38.5 M | 38.7 MB | 4.3 / 6.5 ms | 86 | 19 min |

Every encoder scores 100 % on the held-out generated clauses but 81–86 % on real wording. The templates are too easy; the gap is the honest measure of how much real labelled text matters.

## Reading the results

1. **The combination works.** Every encoder raised recall by 6–9 points and irrelevant F1 by 10–16 points over the rules, on messages nobody had seen. Multi-item splitting went from 5 to 7–8 of 10, and change kind from 75 to 80.
2. **Size buys little past 3 MB.**
   - The 3.3 MB two-layer RoBERTa gets most of the gain.
   - RBT3 is 12× larger and adds 3 points of precision. At 4 ms per clause on a desktop core, it would be slow on the S10's A55 cores.
   - **The recommended candidate is RoBERTa L2-H128.** RoBERTa L4-H256 is the step up if a phone test shows room.
3. **The 64 KB light model** helps recall (+7.4) but not precision. It can run today with no runtime, but it is clearly weaker than any encoder.
4. **Item kind got worse (89 → 78–82).** The model now finds items the rules missed, and their kind is still decided by the rules, which are weakest on exactly those messages. Learning the kind is the next model task.
5. **Errors no system fixed:**
   - exemptions read as items: 「已经交过问卷的同学不用重复提交」「校队同学这周可以不参加跑操」;
   - a follow-up with no marker: 「家长会请家长带笔记本」;
   - 「周三下午第三节起停课，全校消防演练」 split at the wrong place;
   - 「发到群里」 kept as a separate item;
   - for some models, the salutation 「@所有人 周日晚自习前」 or 「通知」 left over as an item.

## Honesty notes

- The same author wrote blind set 3 and the training data. Blind set 3 was sealed first and not read while writing the rest, but shared style can still help the models. A blind set written by someone else, or by real students, would be a stronger test.
- The thresholds were chosen on the spent sets, including aligned blind set 2, which the encoders saw as validation, not training.
- The 600–1,900 MB peak memory in the table is the **training** process. Inference memory on the phone has not been measured. The ONNX files are 3–39 MB, and ONNX Runtime is already in the APK.
- **Licenses:**
  - hfl/rbt3 is Apache-2.0.
  - The uer RoBERTa miniatures and huawei-noah TinyBERT have **no license field on their Hugging Face cards**. Their source projects (UER-py, Huawei Noah's Pretrained-Language-Model) are open source, but the exact terms for these weights must be confirmed before anything ships.
- **Not in the app yet.**
  - The light model is wired in but off by default (`setClauseModel`).
  - No encoder is bundled.
  - The UIE-nano backbone was not fine-tuned this round. It lives in PaddleNLP, and the HF-format encoders were the faster path.

## Next

1. Put RoBERTa L2-H128 in the app as an optional 3.3 MB resource pack, after confirming its license. This needs:
   - a WordPiece tokenizer in TypeScript;
   - a call into the existing native ONNX Runtime (`HaizInferPlugin`).

   Then measure latency and memory on the S10.
2. Add a second output for item kind, and train on the exemption and follow-up patterns that every system still misses.
3. Grow the real-wording data, the main limit. Write blind set 4 before any of it, preferably by someone other than the author of the training data.
