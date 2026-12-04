import assert from "node:assert/strict";
import test from "node:test";
import { recoverCondition } from "./recover_condition.mjs";

const condition="如果节目单没有场次号";
const command="换一张纸";
const raw=condition+command;
const span=(s,e)=>({s,e,text:raw.slice(s,e),score:.75});
const candidate={...span(0,raw.length),condition:span(0,condition.length),
  action:span(condition.length,condition.length+1)};
const input={raw,source:"official"};
const frame={role:"uncertain",span:candidate,fields:[]};
const captured={deep:{frames:[frame]},fast:{frames:[]}};
const proposals={proposals:[candidate]};

test("exact source-backed conditions are recovered as pending tasks",()=>{
  const revised=recoverCondition(input,captured,proposals);
  assert.equal(revised.deep.frames[0].role,"task");
  assert.ok(revised.deep.frames[0].reviewReason);
  assert.equal(revised.deep.frames[0].fields[0].text,condition);
  assert.equal(captured.deep.frames[0].role,"uncertain");
});

test("unknown sources, lookalike history and mismatched evidence preserve the original",()=>{
  assert.equal(recoverCondition({...input,source:"unknown"},captured,proposals),captured);
  assert.equal(recoverCondition({...input,raw:raw+"这周延期"},captured,proposals),captured);
  assert.equal(recoverCondition({...input,raw:raw+"先别换"},captured,proposals),captured);
  const bad={proposals:[{...candidate,action:{...candidate.action,text:"写"}}]};
  assert.equal(recoverCondition(input,captured,bad),captured);
});

test("explicit exemption and other frames that depend on the original remain intact",()=>{
  const exemption={...frame,role:"conditional_exemption"};
  const original={...captured,fast:{frames:[exemption]}};
  assert.equal(recoverCondition(input,original,proposals),original);
  const withParent={...captured,deep:{frames:[frame,{...frame,parent:0,span:{s:raw.length,e:raw.length+6}}]}};
  assert.equal(recoverCondition(input,withParent,proposals),withParent);
});
