// Native 004 · timetable / calendar imports: parse → preview (nothing applied here).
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
const { parseTimetable, parseIcs, icsToItems } = await import("../src/services/scheduleImport.ts");

test("a pasted Excel grid (tabs) becomes a 5-day timetable with rooms", () => {
  const p = parseTimetable("节次\t周一\t周二\t周三\t周四\t周五\n1\t语文\t数学@一号楼302\t英语\t物理\t化学\n2\t数学\t\t—\t生物 205 王老师\t体育");
  assert.equal(p.filled, 8);
  assert.equal(p.week[0][0].subject, "语文");
  assert.equal(p.week[1][0].building, "一号楼");
  assert.equal(p.week[1][0].room, "302");
  assert.equal(p.week[2][1].subject, "");
  assert.equal(p.week[3][1].teacher, "王老师");
  assert.deepEqual(p.warnings, []);
});

test("CSV with quotes and no weekday header still imports, with a warning", () => {
  const p = parseTimetable('#,a,b,c,d,e\n1,"语文",数学,英语,物理,化学');
  assert.equal(p.filled, 5);
  assert.ok(p.warnings.some((w) => /周一/.test(w)));
});

test(".ics: timed, all-day and UTC events; exams are recognised", () => {
  const ics = "BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20261209T080000\nDTEND:20261209T100000\nSUMMARY:期中考试 · 语文\nLOCATION:一号楼302\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART;VALUE=DATE:20261212\nSUMMARY:校运会\nEND:VEVENT\nBEGIN:VEVENT\nSUMMARY:没有时间\nEND:VEVENT\nEND:VCALENDAR";
  const r = parseIcs(ics);
  assert.equal(r.events.length, 2);
  assert.equal(r.warnings.length, 1);
  const items = icsToItems(r.events);
  assert.equal(items[0].kind, "exam");
  assert.equal(items[0].when.start, "2026-12-09T08:00");
  assert.equal(items[0].place, "一号楼302");
  assert.equal(items[1].when.precision, "day");
});
