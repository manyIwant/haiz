import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { makeContext } from "../src/intel/context.ts";
import { decodeStructure } from "../src/intel/structure/decode.ts";
import { encodeStructure, predictStructure, scriptBucket } from "../src/intel/structure/model.ts";
import { openStructure } from "../../intel-lab/r7/ort.mjs";

const prefix = fileURLToPath(new URL("../public/models/structure/distilled", import.meta.url));
const ctx = makeContext({ now: "2026-11-29T20:00", group: "tests",
  events: [{ id:"known",title:"周日清点流程",group:"tests",start:"2026-12-01T16:00" }] });

test("R7 weights use Unicode fallback classes and cover overlapping UTF-16 windows",async () => {
  const model = await openStructure(prefix);
  try {
    const text = "𰻞未登🪁研学记录 ABC １２ ".repeat(22);
    const tokens = encodeStructure(text,model.meta);
    assert.equal(tokens[0].id,scriptBucket("𰻞"));
    assert.equal(tokens[0].e,2);
    assert.notEqual(scriptBucket("𰻞"),scriptBucket("🪁"));
    const prediction = await predictStructure(text,model);
    assert.equal(prediction.logits.size,tokens.length);
    for (const token of tokens) {
      assert.equal(text.slice(token.s,token.e),token.char);
      if (token.e-token.s === 2) assert.ok(Number.isNaN(prediction.boundary[token.s+1]));
    }
  } finally { await model.release(); }
});

test("R7 graph pieces and inherited evidence refer to the untouched message",async () => {
  const model = await openStructure(prefix);
  try {
    const text = "  明天六点半交演讲稿🪁／文件名写本组名\r\n周四带画板 ";
    const graph = await decodeStructure(text,ctx,model);
    assert.ok(graph.candidates.length > 1);
    for (const alternative of graph.candidates) {
      for (const [i,frame] of alternative.frames.entries()) {
        assert.ok(frame.parent === null || frame.parent < i);
        for (const span of [frame.span, ...frame.fields, frame.time?.evidence, frame.action?.evidence].filter(Boolean)) {
          assert.equal(text.slice(span.s,span.e),span.text);
        }
      }
    }
  } finally { await model.release(); }
});

test("the same cancellation can only enter review from an explicitly verified source",async () => {
  const model = await openStructure(prefix);
  try {
    const message = "周日清点流程取消";
    const preview = await decodeStructure(message,ctx,model,{ source:"official" });
    const attempt = preview.selected.find((f) => f.role === "cancel");
    assert.ok(attempt,"fixture must exercise change handling");
    assert.equal(attempt.change.state,"review");
    const unverified = await decodeStructure(message,ctx,model,{ source:"unknown" });
    assert.equal(unverified.selected.find((f)=>f.role==="cancel")?.change.state,"blocked");
    const peer = await decodeStructure(message,ctx,model,{ source:"peer" });
    assert.equal(peer.selected.find((f)=>f.role==="cancel")?.change.state,"blocked");
    assert.equal(ctx.events[0].start,"2026-12-01T16:00");
    assert.equal(ctx.events[0].status,undefined);
  } finally { await model.release(); }
});
