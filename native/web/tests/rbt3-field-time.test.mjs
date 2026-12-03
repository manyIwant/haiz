import assert from "node:assert/strict";
import test from "node:test";
import { makeContext } from "../src/intel/context.ts";
import { representTime } from "../src/intel/fields/time.ts";

const ctx=makeContext({now:"2026-11-29T20:00:00"});
const span=s=>({s:4,e:4+s.length,text:s});
test("RBT3 study keeps school event time without making up a timestamp",()=>{
  for (const [source,reference] of [["第三节下课后","第三节下课"],["运动会结束之后","运动会结束"]]) {
    const record=representTime(span(source),ctx);
    assert.equal(record.type,"event-relative");
    assert.equal(record.relation,"after");
    assert.equal(record.reference,reference);
    assert.equal(record.normalized,null);
    assert.deepEqual(record.evidence,span(source));
  }
  assert.equal(representTime(span("等老师通知"),ctx).type,"pending");
  assert.equal(representTime(span("晚自习之前"),ctx).relation,"before");
});
test("clock ranges retain both endpoints and do not make up a date",()=>{
  const clock=representTime(span("下午一点到下午三点"),ctx);
  assert.equal(clock.type,"range");
  assert.equal(clock.knownClock,"13:00");
  assert.equal(clock.knownEndClock,"15:00");
  assert.equal(clock.knownDate,null);
  assert.equal(clock.normalized,null);
});
test("an explicit date and clock resolve while an approximate clock stays uncertain",()=>{
  assert.equal(representTime(span("明天早上七点半"),ctx).normalized.start,"2026-11-30T07:30");
  assert.equal(representTime(span("明早 8am"),ctx).normalized.start,"2026-11-30T08:00");
  assert.equal(representTime(span("下午四点多"),ctx).knownClock,null);
});
