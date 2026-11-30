# HAIZ Native 004 · Round 4: a licensed, bundled clause model

**Result.** A 3.6 MB model with Apache-2.0 lineage now ships inside the app, with no download. It is distilled from RBT3 and adds an item-kind head. On blind set 3 (a spent set, seen for the second time; see the caveats) Core with this model reaches:

| Metric | Value | Rules alone | Round 3 3.3 MB uer model |
|---|---:|---:|---:|
| Precision | 86.2 | 78.9 | 84.5 |
| Recall | 92.6 | 83.3 | 90.7 |
| Irrelevant-message F1 | 95.0 | 78.9 | 92.3 |
| Item kind | 96.0 | 88.9 | 79.6 |

The model matches its 36 MB RBT3 teacher at a tenth of the size. It takes 0.18 ms per clause on a CI x86 core, and has not yet been measured on a phone.

## 1. Licences

| Weights | Licence | Decision |
|---|---|---|
| uer/chinese_roberta_L-2_H-128 (round 3's 3.3 MB pick) | None. The Hugging Face card has no licence field and there is no LICENSE file. The UER-py repo contradicts itself (sidebar says Apache-2.0, badge says MIT). The training corpus, CLUECorpusSmall, requires a promise not to pass it to third parties. | **Not shipped.** Our fine-tuned copies inherit the same uncertainty. Its CI job is switched off (`ci.json` `runEncoders: false`). |
| huawei-noah/TinyBERT_4L_zh | None on the card | Not used |
| hfl/rbt3 (commit 0aa0527) | apache-2.0 (card checked in CI) | Teacher |
| hfl/minirbt-h256 (commit 446e1b4) | apache-2.0 (card checked in CI) | Student base |

The shipped model is a derivative of the two hfl models. Its notice is at `web/public/models/clause/NOTICE.txt`.

## 2. The models (`ml/train_student.py`, workflow `haiz-ml-student.yml`, run 46341002911)

- **One encoder, two heads:**
  - clause role (8 classes);
  - item kind (6 classes), trained only on item clauses.
- **Kind labels:**
  - generated templates and hand4 carry gold kinds;
  - the aligned spent sets take the gold kind of their items;
  - hand3 (78 rows) takes Core's rule kind.
- **Teacher:** RBT3, fine-tuned for 4 epochs.
- **Students:** minirbt-h256 cut down as follows:
  - 2 layers (0, 5) or 3 layers (0, 2, 5);
  - 128 positions;
  - vocabulary pruned to 8,131 of 21,128 tokens: every single character, ##letters and digits, and every token the training text uses.

  Each student was trained twice:
  - **hard:** labels only;
  - **kd:** labels plus the teacher's soft labels (T = 2, α = 0.5), on the labelled clauses and on 10,000 unlabelled pairs (new generated messages, plus real clauses paired with a different previous clause).
- **Tokenizer check:** the app's TypeScript tokenizer matches the training tokenizer on all 7,116 pairs, with 0 mismatches (`ml/tok-parity.mjs`, `ml/tok_parity.py`).

| Model | Params | INT8 | ms / clause (p50) | ms / 3 clauses | val role acc | val kind acc | blind 3 P / R / irrelevant F1 / kind / multi-item |
|---|---:|---:|---:|---:|---:|---:|---|
| Teacher RBT3 | 37.9 M | 36.4 MB | 1.36 | 3.99 | 86.0 | 80.4 | 86.2 / 92.6 / 95.0 / 88.0 / 8 of 10 |
| L2 hard | 3.7 M | 3.6 MB | 0.18 | 0.54 | 85.0 | 91.3 | 85.7 / 88.9 / 95.0 / 91.7 / 6 of 10 |
| **L2 kd (shipped)** | 3.7 M | 3.6 MB | 0.18 | 0.53 | 86.0 | 89.1 | **86.2 / 92.6 / 95.0 / 96.0 / 7 of 10** |
| L3 hard | 4.5 M | 4.4 MB | 0.25 | 0.73 | 87.0 | 89.1 | 86.0 / 90.7 / 89.5 / 95.9 / 7 of 10 |
| L3 kd | 4.5 M | 4.4 MB | 0.26 | 0.81 | 86.0 | 91.3 | 87.7 / 92.6 / 92.3 / 92.0 / 8 of 10 |

Notes on the table:
- "val" is blind set 2, aligned. It was the validation set, and the thresholds were tuned on it.
- Thresholds were chosen on the spent sets only, per model (`ml/tune-light.mjs`). For every model the kind threshold went to the lowest value tried, 0.5: the kind head beats the rules on the spent sets.
- Raw results, including every miss, are in the CI log. Release assets with SHA256SUMS are on the prerelease `haiz-intel-clause-r4`.

**What distillation bought.** At 2 layers it added 3.7 points of recall (88.9 → 92.6), 4.3 points of kind accuracy and one more multi-item message. That brings the student level with the teacher on recall and irrelevant-message F1. At 3 layers the gains were mixed: precision and multi-item went up, irrelevant-message F1 went down. The third layer is not worth 0.8 MB at this data size.

## 3. Caveats

- **Blind set 3 is spent.** It ran once in round 3 and was not trained on. However, hand4 was written after seeing round 3's error list, so these figures are a second look, not a clean blind result.
- **Blind set 4 is the real test.** It must be written by independent authors, using the collection page (claude.ai artifact "HAIZ 盲测集征集"). It will be read and sealed only after the model is frozen, then run once.
- **Errors every model still makes:**
  - exemptions read as items, even with exemption examples in training: 「已经交过问卷的同学不用重复提交」, 「校队同学这周可以不参加跑操」;
  - an unmarked follow-up: 「家长会请家长带笔记本」;
  - a wrong split: 「周三下午第三节起停课」;
  - 「发到群里」 kept as its own item;
  - missed items from attach over-reach: 集合, 周记, 读后感.

  The first two are a Core issue. The exemption rule needs a group plus 「可以不/不用重复」 form, and the model's `exempt` answer only overrides an existing change or exemption, never a task. That is the next fix.
- **The 95 % recall goal is not met.** Recall is 92.6 at 3.6 MB.
- **Phone numbers do not exist yet.** All latency figures are from a CI x86 core. Phone latency and memory come from the in-app test.

## 4. In the app

- **Where it lives:** `web/public/models/clause/`, containing `model.onnx`, `vocab.txt`, `clause-model.json` (with thresholds and sha256) and `NOTICE.txt`. It ships in the APK and the web preview.
- **Native loading:** `HaizInfer.load({path: "asset:models/clause/model.onnx"})` reads the model from the APK. Only paths under `public/models/` are allowed. It runs on the existing background inference thread, with 1 thread for this model, and is released after 60 s idle or on memory pressure.
- **Code:**
  - `intel/clause.ts` is the runtime;
  - `intel/clause-encode.ts` is the tokenizer;
  - `engine.coreWithModel` computes the guesses for a message's clauses in one batch, then runs Core with them as advice. After 1.5 s, or on any error, it falls back to rules only.
- **Settings:** 智能与资源 › 专用模型 has an on/off switch (on by default). The model also turns itself off on memory pressure or thermal ≥ 3.
- **One-tap device test** (same page):
  - cold load time;
  - PSS before and after;
  - 59 built-in messages × 3 rounds, giving p50/p95 per message and per clause, and rules vs rules + model time;
  - ORT version, memory after the run;
  - every message whose reading changed.

  Results save as JSON. The messages are training sentences, so the test measures speed and memory only, not accuracy.
- **Browser check:** onnxruntime-web runs the same file (preview build). In a desktop Chromium the cold load was 458 ms and a message took 1.8 ms at p50.

## 5. Next

1. Run the device test on the S10 (the report JSON) and read the slow-frame diagnosis.
2. Seal blind set 4 from independent authors and run it once.
3. Fix exemptions in Core and let the model's `exempt` answer override a task.
4. More real-wording data in more voices. The validation gap (100 % on generated clauses, 63–69 % on hand4) shows this is the limit, not model size.
