import assert from "node:assert/strict";
import test from "node:test";
import { makeContext } from "../src/intel/context.ts";
import { fuseFields,routeChoice } from "../src/intel/fusion/policy.ts";

const ctx=makeContext({now:"2026-11-29T20:00:00"});
const frame=(text,s,e,fields=[],role="task")=>({
  role,span:{s,e,text:text.slice(s,e)},fields,parent:null,confidence:.8,sharedTime:false,
});
const graph=(name,frames)=>({name,frames,starts:[],ms:0});
const field=(text,type,s,e)=>({...frame(text,s,e).span,type,confidence:.9});

test("field fusion retains the primary task list and verifies donor owner and source text",()=>{
  const text="下午交登记表不要传照片";
  const original=graph("Claude",[frame(text,0,6)]);
  const donor=graph("R10",[frame(text,0,6,[field(text,"object",3,6)]),frame(text,6,text.length)]);
  const malformed=graph("bad",[frame(text,0,6,[{...field(text,"location",0,2),text:"改写"}])]);
  const f=fuseFields(text,original,[donor,malformed],ctx,"unknown");
  assert.equal(f.output.frames.length,1);
  assert.deepEqual(f.output.frames[0].fields.map(x=>[x.from,x.text]),[["R10","登记表"]]);
  assert.deepEqual(original.frames[0].fields,[]);
  assert(f.trace.some(x=>x.status==="rejected"&&x.reason.includes("原文")));
});
test("a historical change from an unknown sender has no executable or matchable target",()=>{
  const text="花展改到下周";
  const proposal={...frame(text,0,text.length,[],"reschedule"),
    change:{state:"review",reason:"拟议",candidates:["old"]}};
  const fused=fuseFields(text,graph("R10",[proposal]),[],ctx,"unknown");
  assert.deepEqual(fused.output.frames[0].change.candidates,[]);
  assert.equal(fused.output.frames[0].change.state,"blocked");
});
test("complexity routes a conditional message independently of the fast confidence",()=>{
  const text="要是老师没来先别发";
  const base=graph("Claude",[frame(text,0,text.length)]);
  const model=graph("R10",[frame(text,0,text.length,[],"negation")]);
  const config={deep:"R10",threshold:1,margin:0,preferStructured:true,fallbackForSimple:true};
  assert.deepEqual(routeChoice(text,base,model,"unknown",config).primary,model);
  const simple="明天交读书稿";
  const quick=graph("Claude",[frame(simple,0,simple.length)]);
  assert.equal(routeChoice(simple,quick,undefined,"unknown",config).requested,false);
});
