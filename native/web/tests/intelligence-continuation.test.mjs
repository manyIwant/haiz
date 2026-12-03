import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { makeContext } from "../src/intel/context.ts";
import { structureTokens } from "../src/intel/continuation/encode.ts";
import { decodeContinuation } from "../src/intel/continuation/decode.ts";
import { loadClause } from "../../intel-lab/r6/ort.mjs";

const resource=(name)=>fileURLToPath(new URL("../public/models/exp4-structure/"+name+"/",import.meta.url));
test("continued Transformer stitches WordPiece windows and preserves UTF-16 spans",async()=>{
  const model=await loadClause(resource("exp4"));
  try {
    const large="𰻞🪁 明天交英文 essay 作图尺 １２号。".repeat(18);
    const encoded=await structureTokens(large,model);
    assert.ok(encoded.windows>1);
    assert.equal(encoded.data.size,encoded.tokens.length);
    for (const token of encoded.tokens) {
      assert.ok(Number.isFinite(encoded.data.get(token.s).boundary));
      if (large.codePointAt(token.s)>65535) assert.equal(encoded.data.has(token.s+1),false);
    }
    const text=" \uFEFF明天带了器材收据和罩子🪁  周五上交登记图\r\n回执要留档 ";
    const result=await decodeContinuation(text,makeContext(),model);
    assert.ok(result.candidates.length>0);
    for (const candidate of result.candidates) for (const [i,frame] of candidate.frames.entries()) {
      assert.ok(frame.parent===null||frame.parent<i);
      for (const span of [frame.span,...frame.fields,frame.action?.evidence,frame.time?.evidence].filter(Boolean))
        assert.equal(text.slice(span.s,span.e),span.text);
    }
  } finally { await model.sess.release(); }
});

test("continued RBT3 verifies the source and only proposes changes",async()=>{
  const model=await loadClause(resource("rbt3"));
  const events=[{id:"checked",title:"第二场借阅说明",status:"active",group:"fixtures"},
    {id:"different",title:"地理模型演示",status:"active",group:"fixtures"}];
  try {
    const ctx=makeContext({group:"fixtures",events});
    const raw="第二场借阅说明取消。";
    const verbatim=JSON.stringify(ctx.events);
    const trusted=await decodeContinuation(raw,ctx,model,{source:"official"});
    const eligible=trusted.candidates.flatMap(c=>c.frames).find(f=>f.role==="cancel"&&f.change?.state==="review");
    assert.ok(eligible);
    const peer=await decodeContinuation(raw,ctx,model,{source:"peer"});
    const blocked=peer.candidates.flatMap(c=>c.frames).filter(f=>f.role==="cancel");
    assert.ok(blocked.length);
    assert.ok(blocked.every(f=>f.change?.state==="blocked"));
    assert.equal(JSON.stringify(ctx.events),verbatim);
  } finally { await model.sess.release(); }
});
