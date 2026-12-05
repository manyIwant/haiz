import test from "node:test";
import assert from "node:assert/strict";
import { splicePlan } from "../../../web/src/intel/unified/segment-splice.mjs";

const raw = "收黄盒，明早交清单，再领蓝绳";
const frame = (s, e, role = "task", fields = []) => ({role, span: {s,e,text:raw.slice(s,e)}, parent: null, fields});
const action = (s,e) => ({type:"action",s,e,text:raw.slice(s,e)});
const row={text:raw,sender:"official"};
const evidence={s:4,e:6,text:raw.slice(4,6)};
const time={owner:0,evidence,value:{label:"明早"}};
const unchanged={...frame(4,9),time};
const base={frames:[unchanged,frame(10,14,"requirement")]};
const proposed={frames:[frame(0,3,"task",[action(0,1)]),frame(4,9),frame(10,14,"task",[action(11,12)])]};

test("preserves existing time when inserting a task before it",()=>{
  const result=splicePlan(row, base, {frames:[]}, proposed, []);
  assert.equal(result.length,3);
  assert.deepEqual(result[1].time,{...time,owner:1});
  assert.equal(result[1].reviewReason, undefined);
  assert.match(result[0].reviewReason,/确认/);
});
test("rejects removing a frame referenced by a preserved anchor",()=>{
  const original={frames:[{...unchanged,time:{...time,owner:1}},base.frames[1]]};
  assert.equal(splicePlan(row,original,{frames:[]},proposed,[]),null);
});
test("rejects changing the extent of a protected time frame",()=>{
  const changed={frames:[proposed.frames[0],frame(4,8,"task",[action(6,7)]),proposed.frames[2]]};
  assert.equal(splicePlan(row,base,{frames:[]},changed,[]),null);
});
test("attachment protection prevents promoting a dependent requirement to an independent task",()=>{
  const original = {frames:[unchanged,{...base.frames[1],parent:0}]};
  assert.equal(splicePlan(row,original,{frames:[]},proposed,[])[2].role,"task");
  assert.equal(splicePlan(row,original,{frames:[]},proposed,[],true),null);
  assert.equal(splicePlan(row,base,{frames:[]},proposed,[],true)[2].role,"task");
});
test("attachment protection remaps a retained requirement to its original owner",()=>{
  const original = {frames:[unchanged,{...base.frames[1],parent:0}]};
  const inserted = {frames:[proposed.frames[0],proposed.frames[1],base.frames[1]]};
  assert.equal(splicePlan(row,original,{frames:[]},inserted,[],true)[2].parent,1);
});
test("verified source is required",()=>{
  assert.equal(splicePlan({...row,sender:"unknown"},base,{frames:[]},proposed,[]),null);
});
