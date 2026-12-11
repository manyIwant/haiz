// Substance · the gesture primitives behave like the system they are modelled on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { springOf, project, pickStop, rubber, band, releaseDamping } from "../src/lab/gesture.ts";

test("a 0.5 s, fully damped spring is critically damped", () => {
  const { k, c } = springOf(1, 0.5);
  assert.ok(Math.abs(c - 2 * Math.sqrt(k)) < 1e-9);
});
test("a 1000 px/s throw at the normal deceleration rate travels 499 px", () => {
  assert.ok(Math.abs(project(1000) - 499) < 0.5);
  assert.equal(project(0), 0);
});
test("the stop is picked from the projection, not from the finger", () => {
  // let go at 420 (nearer the middle stop) while still moving up fast: it goes to the top
  assert.equal(pickStop([90, 420, 720], 420, -1400), 90);
  // same place, no velocity: it stays
  assert.equal(pickStop([90, 420, 720], 420, 0), 420);
});
test("the rubber band gives less and less, and never more than the container", () => {
  const a = rubber(50, 800), b = rubber(100, 800), c = rubber(10000, 800);
  assert.ok(a > 0 && b > a && b - a < a);
  assert.ok(c < 800);
  assert.equal(rubber(-50, 800), -a);
  assert.equal(band(10, 0, 100, 800), 10);
  assert.ok(band(150, 0, 100, 800) < 150);
});
test("bounce only for a throw toward the target", () => {
  assert.equal(releaseDamping(3000, false), 1);
  assert.equal(releaseDamping(0, true), 1);
  assert.ok(releaseDamping(3000, true) >= 0.8 && releaseDamping(3000, true) < 1);
});
