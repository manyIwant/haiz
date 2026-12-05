// 下文 III · the dial's seasons come from Haikou's real day length, not a decorative curve.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayLength, semesterStart } from '../src/afterword/seasons.ts';

test('Haikou days are longest near the June solstice and shortest near the December one', () => {
  const jun = dayLength(new Date(2026, 5, 21)), dec = dayLength(new Date(2026, 11, 21));
  assert.ok(jun > 13 && jun < 13.5, `June ${jun}`);
  assert.ok(dec > 10.6 && dec < 11.1, `December ${dec}`);
  // equinoxes sit near twelve hours
  assert.ok(Math.abs(dayLength(new Date(2026, 2, 20)) - 12) < 0.15);
  assert.ok(Math.abs(dayLength(new Date(2026, 8, 23)) - 12) < 0.15);
});
test('the semester year starts on 1 September, also for dates in spring', () => {
  assert.equal(semesterStart(new Date(2026, 11, 7)).getTime(), new Date(2026, 8, 1).getTime());
  assert.equal(semesterStart(new Date(2027, 2, 1)).getTime(), new Date(2026, 8, 1).getTime());
});
