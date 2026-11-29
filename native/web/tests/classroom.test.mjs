// Native 003 · the intake chain on the page side: first switch-on with no group, import of what the
// phone queued, recognition, dedupe across groups, and confirmation into a task and a schedule entry.
// (The phone side — access, listener, group match, task words — is HaizIntakePolicyTest.java.)
import { test } from "node:test";
import assert from "node:assert/strict";

// the smallest browser the store needs
const noop = () => {};
const el = () => ({ style: { setProperty: noop }, dataset: {}, classList: { add: noop, remove: noop, toggle: noop }, setAttribute: noop, appendChild: noop, addEventListener: noop });
Object.assign(globalThis, {
  innerWidth: 360, innerHeight: 800, devicePixelRatio: 3,
  location: { hash: "#/inbox", search: "", href: "http://localhost/#/inbox" },
  matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop, addListener: noop }),
  requestAnimationFrame: (f) => setTimeout(() => f(performance.now()), 16), cancelAnimationFrame: clearTimeout,
  addEventListener: noop, removeEventListener: noop, history: { length: 1, pushState: noop, replaceState: noop },
  document: { documentElement: el(), body: el(), hidden: false, addEventListener: noop, removeEventListener: noop, createElement: el, querySelector: () => null, getElementById: () => null },

});
globalThis.window = globalThis;
globalThis.localStorage ??= { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); }, removeItem(k) { this._m.delete(k); } };
const { getState, setState } = await import("../src/app/store.ts");
const inbox = await import("../src/intake/inbox.ts");
const cls = await import("../src/services/classroom.ts");
const cap = await import("../src/services/capture.ts");

// one device, two local identities: the class server is shared, each identity's state is its own
let teacherState, studentState;
const as = (who) => { if (who === "teacher") { studentState = { classes: getState().classes, raws: getState().raws, items: getState().items }; setState(teacherState); } else { teacherState = { classes: getState().classes, raws: getState().raws, items: getState().items }; setState(studentState); } };
setState({ identity: { id: "t", name: "王老师" }, classes: [], raws: [], items: [] });
teacherState = { classes: [], raws: [], items: [] }; studentState = { classes: [], raws: [], items: [] };

test("a teacher publish reaches the student, becomes a 事项 only after confirmation, and revise / withdraw follow it", async () => {
  const k = await cls.classService.create("高二（3）班", "演示中学", "王老师");
  const post = await cls.classService.publish({ classId: k.id, kind: "activity", title: "年级大会", body: "全体同学参加", author: "王老师", when: { start: "2026-12-03T15:30", end: null, deadline: false, precision: "minute", label: "" }, place: "报告厅" });

  as("student");
  setState({ identity: { id: "s", name: "林知夏" } });
  await assert.rejects(cls.classService.publish({ classId: k.id, kind: "notice", title: "x", body: "", author: "学生" }), /只有创建这个班级的教师/);
  await cls.classService.join(k.code);
  const raw = getState().raws.find((r) => r.source === "class");
  assert.ok(raw, "delivered to 收件");
  assert.equal(getState().items.length, 0, "nothing is added before the student confirms");
  const it = cap.acceptCandidate(raw.id, raw.result.items[0].id);
  assert.equal(it.classRef.postId, post.id);
  assert.equal(getState().events.length, 1, "it is on the schedule");

  as("teacher");
  await cls.classService.revise(post.id, { when: { start: "2026-12-04T15:30", end: null, deadline: false, precision: "minute", label: "" }, place: "体育馆" });
  as("student");
  cls.syncFromClasses();
  let mine = getState().items.find((i) => i.id === it.id);
  assert.equal(mine.when.start, "2026-12-04T15:30");
  assert.equal(mine.place, "体育馆");
  assert.equal(mine.history.at(-1).op, "class-update");
  assert.match(mine.history.at(-1).note, /时间/);
  cls.syncFromClasses();
  assert.equal(getState().items.find((i) => i.id === it.id).history.length, mine.history.length, "applying the same version twice changes nothing");

  as("teacher");
  await cls.classService.withdraw(post.id);
  as("student");
  cls.syncFromClasses();
  mine = getState().items.find((i) => i.id === it.id);
  assert.equal(mine.status, "cancelled");
  assert.equal(mine.history.at(-1).op, "class-withdraw");
  assert.equal(getState().events.length, 0, "withdrawn: off the schedule");
});

test("roster import is a preview with skipped lines, and the built-in roster is fictional", () => {
  const r = cls.parseRoster("姓名,座位\n林知夏,A1\n陈子墨\n13800138000\n");
  assert.deepEqual(r.rows.map((x) => x.name), ["林知夏", "陈子墨"]);
  assert.equal(r.skipped.length, 1);
  assert.equal(cls.fictionalRoster(45).length, 45);
});
