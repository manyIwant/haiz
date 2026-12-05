// 未来信箱 · the letter's life: arrival by date is a fact; arrival by event is only ever proposed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advance, confirmCandidate, developed, dueAt, triggerText } from '../src/post/model.ts';
import { smart, random } from '../src/post/engine/compose.ts';
import { sampleLetters } from '../src/post/sample.ts';

const D = 864e5, T0 = Date.parse('2026-12-01T12:00:00Z');
const stamp = smart({ title: '期中考完的我', send: new Date(T0).toISOString(), arrive: null })[0];
const L = (trigger, extra = {}) => ({ id: 'L1', title: 't', body: 'b', sentAt: new Date(T0).toISOString(), trigger, state: 'sealed', stamp, print: { mis: [[0,0],[1,0],[0,0]], relief: 12, exposure: 1, wash: 1, light: [0,0,1], auto: true }, history: [], ...extra });
const item = (o) => ({ id: 'i1', title: '化学实验 · 酸碱滴定', status: 'active', when: { start: new Date(T0 + 5 * D).toISOString(), precision: 'minute' }, ...o });

test('a date letter arrives on its date, not before', () => {
  const l = L({ kind: 'date', at: new Date(T0 + 3 * D).toISOString() });
  assert.equal(advance([l], [], T0 + 2 * D)[0].state, 'sealed');
  const a = advance([l], [], T0 + 3 * D)[0];
  assert.equal(a.state, 'arrived'); assert.equal(a.history.at(-1).op, 'arrived');
});
test('advance returns the same array when nothing changed', () => {
  const ls = [L({ kind: 'date', at: new Date(T0 + 3 * D).toISOString() })];
  assert.equal(advance(ls, [], T0 + D), ls);
});
test('an item letter becomes a candidate, never arrived, when its item happens', () => {
  const l = L({ kind: 'item', itemId: 'i1', label: '化学实验' }, { routeAt: item().when.start });
  const c = advance([l], [item()], T0 + 6 * D)[0];
  assert.equal(c.state, 'candidate'); assert.ok(c.candidate.reason.includes('化学实验'));
  assert.equal(confirmCandidate(c, true, T0 + 6 * D).state, 'arrived');
});
test('a moved item re-addresses the letter and keeps the old address in history', () => {
  const l = L({ kind: 'item', itemId: 'i1', label: '化学实验' }, { routeAt: item().when.start });
  const moved = item({ when: { start: new Date(T0 + 9 * D).toISOString(), precision: 'minute' } });
  const r = advance([l], [moved], T0 + D)[0];
  assert.equal(r.state, 'sealed'); assert.equal(r.routeAt, moved.when.start); assert.equal(r.history.at(-1).op, 'rerouted');
  assert.equal(dueAt(r, [moved]), Date.parse(moved.when.start));
});
test('a free-text event is proposed from a similar item; "no" rejects that item for good', () => {
  const l = L({ kind: 'event', text: '化学实验' });
  const c = advance([l], [item({ status: 'done' })], T0 + D)[0];
  assert.equal(c.state, 'candidate');
  const no = confirmCandidate(c, false, T0 + D);
  assert.equal(no.state, 'sealed'); assert.deepEqual(no.rejected, ['i1']);
  assert.equal(advance([no], [item({ status: 'done' })], T0 + 2 * D)[0].state, 'sealed');
});
test('a vague item never triggers on time alone', () => {
  const l = L({ kind: 'item', itemId: 'i1', label: 'x' });
  assert.equal(advance([l], [item({ when: { start: new Date(T0).toISOString(), precision: 'vague' } })], T0 + 30 * D)[0].state, 'sealed');
});
test('development follows real days and never completes without arrival', () => {
  const l = L({ kind: 'date', at: new Date(T0 + 10 * D).toISOString() });
  assert.equal(developed(l, [], T0), 0);
  assert.ok(Math.abs(developed(l, [], T0 + 5 * D) - 0.5) < 1e-9);
  assert.ok(developed(L({ kind: 'event', text: 'x' }), [], T0 + 400 * D) <= 0.9);
  assert.equal(developed({ ...l, state: 'arrived' }, [], T0), 1);
});
test('stamps are reproducible from their spec', () => {
  const a = random({ title: 'x', send: '2026-12-01T00:00:00Z' }, 42), b = random({ title: 'x', send: '2026-12-01T00:00:00Z' }, 42);
  assert.deepEqual(a, b);
  const s = smart({ title: '期中考试', send: '2026-12-01T13:00:00Z' });
  assert.equal(s.length, 3); assert.ok(s.every((x) => x.why.length));
});
test('sample letters cover every state', () => {
  const st = new Set(sampleLetters(T0).map((l) => l.state));
  for (const k of ['arrived', 'candidate', 'sealed', 'reunited']) assert.ok(st.has(k), k);
  assert.ok(triggerText({ kind: 'event', text: '台风' }, []).includes('台风'));
});
