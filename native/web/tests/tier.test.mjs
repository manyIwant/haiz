import test from "node:test";
import assert from "node:assert/strict";
import { deviceTier } from "../src/ui/tier.ts";

test("a vivo S10-class phone keeps the standard glass", () => {
  assert.equal(deviceTier({ hardwareConcurrency: 8, deviceMemory: 8 }), "standard");
});
test("a four-core school machine or a 2 GB phone drops the backdrop pass", () => {
  assert.equal(deviceTier({ hardwareConcurrency: 4, deviceMemory: 8 }), "low");
  assert.equal(deviceTier({ hardwareConcurrency: 8, deviceMemory: 2 }), "low");
});
test("asking the system for less transparency always wins", () => {
  assert.equal(deviceTier({ hardwareConcurrency: 16, deviceMemory: 16 }, true), "low");
});
test("unknown hardware is not punished", () => {
  assert.equal(deviceTier({}), "standard");
});
test("an iPhone is never downgraded by WebKit's rounded core count", () => {
  assert.equal(deviceTier({ hardwareConcurrency: 4, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" }), "standard");
});
