# Challenge set 4-A and the 4-B time-base rerun: frozen report

**In one line.** On 4-A, rules alone get 9 of 32 cases right. Rules plus the HAIZ model get 10 of 32. The model fixes 3 cases and breaks 2. On the 4-B rerun with the corrected time base, rules alone score 18/40 under the original scoring and 19/40 under the corrected scoring. Rules plus the model score 20/40 under both. The corrected base did not change a single verdict.

Both sets are **challenge sets, not unbiased blind sets.** An outside author wrote them, but that author already knew some of the earlier failures. Neither set may be merged into a main blind score.

## Frozen versions (no change between 4-B, 4-A and this rerun)

- **Rules and engine:** `native/web/src` is unchanged since commit 23ee29c (exp.3, 1.9.0-native.004-exp.3).
- **Model:** student-L2-kd, 3.6 MB INT8, sha256 `de567bf632fc8c6f44adfcdc044e57ed1902555e5592694f459facc73750edf6`. Thresholds come from its `clause-model.json`.
- **Sealing:** the case files were committed before the first run, in commit 25779d3. The seal is in `intel-lab/results/blind4a-seal.json`:
  - `samples/blind4a.mjs`, sha256 `f8fea5bb…4090`;
  - `samples/blind4b-r2.mjs`.
- **Order of work:** no code was changed and no model was trained after the 4-B failures were seen. 4-A ran on the same frozen state.
- **Time base for both sets:** Sun 2026-11-29 20:00 Asia/Shanghai. So 明天 is Mon 11-30, 周三 is 12-02 and 周五 is 12-04.
- **Standard answers are for scoring only.** They are never passed to Core or to the model.
- **Message metadata:** time, sender and group are passed as context, never as message text.
- **Model path:** the app's own path, `engine.coreWithModel`, then the relation engine. It loads the bundled ONNX file through onnxruntime-web, the same runtime the app uses.
- **Runner and data:**
  - runner: `intel-lab/ml/run-blind4a.mjs`, with helpers in `ml/challenge-lib.mjs`;
  - raw output: `intel-lab/results/blind4a/run.json`. For every case and every step it holds the clauses, the model's role and kind for each clause, both readings, and the final state.

## How multi-message cases were run (A25 to A32)

- The messages go in one at a time, in time order, each at its own time and with its sender. Each reading is applied to the item list before the next message.
- Each step records its candidate items and changes. The confirmed result is then applied:
  - new items are added, and duplicates are skipped;
  - a matched reschedule moves the item;
  - cancel and retract remove the item;
  - amend and exempt are added as notes;
  - an amend can also set the place.
- The final list is scored.
- Equivalent structures are accepted. For example, in A04 校服 can be either a requirement of 升旗 or its own item. For details, see the `expect` checks in `samples/blind4a.mjs`.

## 4-A results

| | Rules only | Rules + model |
|---|---:|---:|
| Cases fully correct | **9 / 32** (28 %) | **10 / 32** (31 %) |
| Single messages A01–A24 | 8 / 24 | 8 / 24 |
| Multi-message A25–A32 | 1 / 8 | 2 / 8 |
| Messages that should give no task (A17–A24, 8 cases): no false task | 4 / 8 | 6 / 8 |

What the model changed:
- **Fixed:**
  - A18 (「我以为今天要交那个报告」, chatter);
  - A24 (「不是让你们现在交 / 是让你们先准备好」);
  - A29 (the teacher's 化学随堂检测, which rules had dropped as irrelevant).
- **Broke:**
  - A04: with the model on, the 「校服穿整套」 clause was taken as an attachment, but the attachment step then lost it.
  - A06: the model's kind said homework 0.94, overriding the correct exam.

**A disclosed weak spot in the checks.** A11 passes, but the moved 班会 lands on 11-30 08:30, not on 周三. The 「周三」 was dropped when the new time was read. The check only asked for two changes, so this was not caught. Read strictly, A11 fails, giving 8/32 and 9/32.

## Every 4-A failure for the whole engine (rules + model), with its cause

The causes follow the protocol. If Core splits a message wrongly before the model sees it, the case counts as an engine failure even when the model's own guess was right.

| Case | What came out | Main cause | Also |
|---|---|---|---|
| A01 | One homework item: 「英语课把上次发的那张阅读卷拿出来讲 别放宿舍」 | Core splitting: the space clause 「别放宿舍了」 stayed attached | Kind: should be bring, both systems said homework |
| A02 | Nothing (irrelevant) | Core rules: 「…记得补一下哈～」 read as chatter | Model also said none 0.99 |
| A03 | Item with no place: 「报告厅 高一全体」 | Fields: 报告厅 not taken as the place, 高一全体 not taken as the audience | |
| A04 | 升旗 only | Model role: attach 1.00 for 「校服穿整套」, then the attach step dropped it | Rules alone pass |
| A05 | Unmatched amend, no item | Core rules: 「…直接放我桌上就好」 read as a change to an existing item | Model none 0.99 |
| A06 | Homework | Model kind: homework 0.94 overrode exam | Rules alone pass |
| A07 | Nothing (irrelevant) | Core rules: 「体育课室内」 not read as a change | Model none 1.00 |
| A08 | Item, no audience | Fields: 数学课代表 not taken as the audience | Rules alone said irrelevant; the model recovered the item |
| A09 | One merged item for three subjects | Core splitting: spaces, no punctuation | |
| A10 | Nothing | Core splitting: 「数学书就不用带了」 sat in the bring item, so 了 became a material | Model then said none 0.90 and 圆规 was lost too |
| A12 | Report with no date | Core attachment: 「周五交」 attached, but its date was not carried over | |
| A13 | One merged item on 11-30 | Core splitting (spaces) | Time: 「下午」 at 20:00 was moved to tomorrow, but the answer says leave it ambiguous |
| A15 | One merged item 「交班费 班服的钱，别收」 | Core splitting: two subjects plus a negation in one clause | |
| A16 | Unmatched amend, no new item | Core rules: 「另外英语加一篇完形」 read as an amend | Model amend 0.99 |
| A21 | Item 运动会 | Core rules: the conditional 「要是…估计…吧」 is not blocked | Model item 0.97 |
| A22 | Item 「昨天交的那份名单…」 | Core rules: a past action read as a task | Model amend 0.53, below its threshold |
| A25 | Two items: the old place and a new item 「去一号楼大厅」 | History linking: the place change was not linked to the meeting | 「时间不变」 ignored |
| A26 | Rules: the whole exercise removed. Model: one stray item | History linking: 「45页不用做了」 is a partial cancel, but it removed the whole item | The model turned 「44页最后一道先跳过」 into an item |
| A28 | One merged item moved to 11-30 | Core splitting in step 1 (读后感 + 实践记录) | History: the ambiguous 「那个」 was not held for confirmation, and step 3 's clarification was ignored |
| A30 | Both meetings kept | Core rules: the retraction 「发错班了 当我没说」 was not recognised | Model none 0.90 |
| A31 | Three items instead of one | History linking: the follow-up requirements became new items | |
| A32 | Deadline stays 11-29 22:00 | History linking: 「明晚之前补上」 read as an amend, not as an extension for those who have not handed in | Rules alone also made 「我交了」 into an item |

**Main causes, counted (22 failures of the rules + model engine):**

| Main cause | Count | Cases |
|---|---:|---|
| Core rules: chatter, conditional, past, retraction, amend misread | 7 | A02 A05 A07 A16 A21 A22 A30 |
| Core splitting | 6 | A01 A09 A10 A13 A15 A28 |
| History linking (multi-message) | 4 | A25 A26 A31 A32 |
| Field extraction (place, audience, attached date) | 3 | A03 A08 A12 |
| Model role or kind | 2 | A04 A06 |

The model's own guess was also wrong in 6 cases where it was not the main cause: A02, A05, A07, A21, A30 and A10. That points to its training data more than to its size, because these phrasings (「补一下哈」, 「当我没说」, conditionals) are rare in it.

## Step-by-step log, multi-message cases (rules + model)

| Case | Step 1 | Step 2 | Step 3 | Final | Expected |
|---|---|---|---|---|---|
| A25 | New: 学生会集合, 11-30 17:00, @图书馆 | New item: 「去一号楼大厅」 (should amend the place) | 「时间不变」: irrelevant | 2 items | 1 item, 17:00, 一号楼大厅 |
| A26 | New: 数学练习册42-45页, 11-30 | New item: 「44页最后一道先跳过」 (rules: irrelevant) | Cancel, matched to the whole item | Rules: none. Model: stray item | 1 item, 42–44, without the last question on p.44 |
| A27 | New: 研学回执, tonight, 对象 参加研学的同学 | Amend: 「纸质版签过字的就不用填」 added as a note | none | ✓ | ✓ |
| A28 | New: one merged item, 12-02 | Reschedule 「那个」, 1 alternative, moved to 11-30 | 「我说的是实践记录」: dropped | 1 item, 11-30 | 读后感 12-02; 实践记录 next week; confirm first |
| A29 | New: 化学随堂检测, 11-30 11:20 (rules: irrelevant) | 「不考了…哈哈哈」 from a classmate: irrelevant | Irrelevant | ✓ (rules: ✗) | Test kept |
| A30 | New: 全班开会, 11-30 12:00 | 「发错班了 当我没说」: irrelevant | New: 开会 12-02 12:00 | 2 meetings | Only 12-02 |
| A31 | New: 研究性学习报告, 12-04 23:59 | New item (should be requirements) | New item 「组长负责收齐」 + 「不用每个人单独发我」 | 3 items | 1 item with requirements |
| A32 | New: 志愿活动心得, 11-29 22:00 | 「我交了」: irrelevant (rules: an item) | Amend, unmatched | Deadline unchanged | Deadline moved to 11-30 evening; not marked done |

## 4-B time-base rerun (时间基准修正复测, not a new blind test)

This is the same frozen code and model, with the base changed to Sun 2026-11-29 20:00. Every date in the scoring moves back one day (12-01 → 11-30). B05's preset 大扫除 is now 11-30 16:30.

| | First run (Mon base) | Rerun, original scoring | Rerun, corrected scoring |
|---|---:|---:|---:|
| Rules only, fully correct | 19 / 40 | 18 / 40 | 19 / 40 |
| Rules + model, fully correct | 20 / 40 | 20 / 40 | 20 / 40 |
| Rules only, item recall | 41 / 60 | 41 / 60 | 41 / 60 |
| Rules + model, item recall | 42 / 60 | 42 / 60 | 42 / 60 |
| Units with the right date: rules / rules + model | 38/41, 37/42 | 38/41, 37/42 | 38/41, 37/42 |

**Original vs corrected scoring.** The original scoring keeps the "must be a deadline" flag on B01's 「物理实验报告周五提交」. The corrected one drops it, as you accepted. The only message this changes is B01-5 under rules alone: it fails under the original scoring and passes under the corrected one. The first run's 19/40 was already scored without the flag, as disclosed then.

**The base change moved no verdict.** Every relative date (明天, 周五, 今晚) resolved the same way relative to its base. All 8 remaining date errors are unrelated to the base:
- B01-1 and B01-3 (model): 英语报纸 split off without its date.
- B04-1, B04-3 and B04-5: the 「交过的不用」 item has no date.
- B07-3 (model): the report split from 「周五」.

The full failure list and its causes from the first run still stand: splitting 13, exemption 4, time 3, model role and kind 4 + 4. They are in `BLIND4B.md`.

## What this says for the next round (Semantic Boundary)

- **Splitting is the largest single cause.** It accounts for 6 of the 4-A failures and 13 of the 20 4-B failures. It is the same failure each time: one clause holds two tasks, or a negation, joined by a space or by nothing. This is what the boundary head is for.
- **The second cause is rule-level intent.** This covers chatter vs a light request, conditionals, past actions and retractions. It also covers 「另外…加…」, which should be a new item and not an amend. The model already has the roles for these, but its training data lacks these phrasings. It needs varied data, not a bigger model.
- **History linking is the third.** It covers partial cancels, place-only changes, follow-up requirements, extensions for those who have not handed in, and holding an ambiguous 「那个」 for confirmation. This is relation-engine work, not model work.
- **4-A and 4-B are now regression sets only.** The next round will be judged on a brand-new set.
