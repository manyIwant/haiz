// 下文 II · numerals turn the way the number moves; big numbers only when a number helps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turnTarget, turnDuration, urgency } from '../src/afterword/motionmath.ts';

test('a countdown digit steps back one place, never spins forward through nine', () => {
  // column resting on 4 (strip 14), number decreasing to …3
  assert.equal(turnTarget(14, 3, true), 13);
  // 0 → 9 while counting down: one step back across the band edge, not nine forward
  assert.equal(turnTarget(10, 9, true), 9);
});
test('an increasing number turns forward by the shortest way', () => {
  assert.equal(turnTarget(14, 5, false), 15);
  assert.equal(turnTarget(19, 0, false), 20);
});
test('an interrupted turn retargets from where the column visibly is', () => {
  // halfway between 6 and 7 (16.5), new digit 2 while increasing → forward to 22
  assert.equal(turnTarget(16.5, 2, false), 22);
  // same position, decreasing to 2 → back to 12
  assert.equal(turnTarget(16.5, 2, true), 12);
});
test('one step is quick, big jumps are capped', () => {
  assert.ok(turnDuration(1, false) <= 210);
  assert.ok(turnDuration(9, false) <= 460);
  assert.equal(turnDuration(30, false), 460);
});
test('a lesson end is counted down only in its last five minutes', () => {
  assert.equal(urgency('lessonEnd', 38 * 6e4, true), null);
  assert.deepEqual(urgency('lessonEnd', 4.2 * 6e4, true), { v: 5, unit: '分钟后下课', tone: 'lamp' });
});
test('a deadline within the hour turns 榄仁; a date-only deadline is never counted down', () => {
  assert.equal(urgency('deadline', 40 * 6e4, true).tone, 'due');
  assert.equal(urgency('deadline', 40 * 6e4, false), null);
  assert.equal(urgency('deadline', 61 * 6e4, true), null);
});
