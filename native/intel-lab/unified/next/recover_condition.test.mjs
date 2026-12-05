import assert from "node:assert/strict";
import test from "node:test";
import { addConditionEvidence,mergeConditionalFragments,recoverCondition } from "./recover_condition.mjs";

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

test("confirmed forwarding can supply evidence for an existing task only",()=>{
  const forwarding={raw,source:"unknown",sender:{state:"confirmed",assignment:{role:"representative"}}};
  assert.equal(addConditionEvidence(forwarding,captured,proposals),captured);
  const task={...captured,deep:{frames:[{...frame,role:"task"}]}};
  const updated=addConditionEvidence(forwarding,task,proposals);
  assert.equal(updated.deep.frames.length,1);
  assert.equal(updated.deep.frames[0].role,"task");
  assert.equal(updated.deep.frames[0].fields[0].text,condition);
  assert.equal(addConditionEvidence({raw,source:"unknown"},task,proposals),task);
});

test("one fragmented condition merges without importing an attached outside requirement",()=>{
  const fragment={...captured,deep:{frames:[
    {...frame,role:"task",span:span(0,condition.length)},
    {...frame,role:"requirement",parent:0,span:span(condition.length,raw.length)},
  ]}};
  const result=mergeConditionalFragments(input,fragment,proposals);
  assert.equal(result.deep.frames.length,1);
  assert.equal(result.deep.frames[0].action.evidence.text,"换");
  const outside={...fragment,deep:{frames:[...fragment.deep.frames,
    {...frame,role:"requirement",parent:1,span:{s:raw.length+1,e:raw.length+4}}]}};
  assert.equal(mergeConditionalFragments(input,outside,proposals),outside);
});

test("a separate punctuation-delimited requirement cannot be folded into the task",()=>{
  const notice=raw+"，封面要留白";
  const extra={s:raw.length+1,e:notice.length,text:"封面要留白"};
  const request={proposals:[{...candidate,e:notice.length,text:notice}]};
  const original={...captured,deep:{frames:[
    {...frame,role:"task"},
    {...frame,role:"requirement",parent:0,span:extra},
  ]}};
  assert.equal(mergeConditionalFragments({...input,raw:notice},original,request),original);
});
