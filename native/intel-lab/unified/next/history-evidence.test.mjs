import test from "node:test";
import assert from "node:assert/strict";
import {historyEvidence,realignHistory,verifyHistory} from "../../../web/src/intel/unified/segment-history.mjs";

const event = {id:"event-open",title:"翻页杆检查报告",group:"lab",status:"active"};
const second = {id:"event-new",title:"排风板登记",group:"lab",status:"active"};
const row = (text,events=[event]) => ({sender:"official",channel:"lab",text,events});
const frame = (text,role="cancel") => ({role,span:{s:0,e:text.length,text},fields:[],
  change:{state:"review",candidates:["event-open"]}});

test("accepts explicit cancellation and rescheduling target",() => {
  const cancel = "取消翻页杆检查报告的收取";
  const reschedule = "翻页杆检查报告改到周五交";
  assert.equal(historyEvidence(row(cancel),frame(cancel)),"named");
  assert.equal(historyEvidence(row(reschedule),frame(reschedule,"reschedule")),"named");
});
test("recency and group alone do not authorize choosing an unrelated active event",() => {
  const text = "排风板登记取消";
  const src = {frames:[frame(text)]};
  const out = verifyHistory(row(text),src,true);
  assert.equal(out.frames[0].change.state,"blocked");
  assert.deepEqual(out.frames[0].change.candidates,[]);
  assert.deepEqual(out.frames[0].span,src.frames[0].span);
});
test("requires unambiguous history for a literal backward reference",() => {
  const text = "刚才布置的那项改到周四";
  assert.equal(historyEvidence(row(text),frame(text,"reschedule")),"explicit-reference");
  assert.equal(historyEvidence(row(text,[event,second]),frame(text,"reschedule")),"unverified");
});
test("no proof across a clause or from a new time clause",() => {
  const between = "其他事项取消，翻页杆检查报告照常";
  const future = "那件事改到周一和翻页杆检查报告一起交";
  assert.equal(historyEvidence(row(between),frame(between)),"unverified");
  assert.equal(historyEvidence(row(future),frame(future,"reschedule")),"unverified");
});
test("recovers explicit evidence omitted by the original change frame",() => {
  const text = "翻页杆检查报告改到周四";
  const start=text.indexOf("改到");
  const original={...frame(text,"reschedule"),span:{s:start,e:text.length,text:text.slice(start)}};
  const out=realignHistory(row(text),{frames:[original]});
  assert.equal(out.frames[0].change.state,"review");
  assert.equal(out.frames[0].span.text,text);
});
test("realignment does not cross an existing task",() => {
  const text = "翻页杆检查报告取消";
  const cut=text.indexOf("取消");
  const original={...frame(text),span:{s:cut,e:text.length,text:text.slice(cut)}};
  const task={role:"task",span:{s:0,e:cut,text:text.slice(0,cut)},fields:[]};
  const out=realignHistory(row(text),{frames:[task,original]});
  assert.equal(out.frames[1].change.state,"blocked");
  assert.deepEqual(out.frames[0],task);
});
test("literal-conflict review preserves previously validated aliases",() => {
  const text="翻页杆检查取消";
  const original=frame(text);
  assert.equal(realignHistory(row(text),{frames:[original]},true).frames[0].change.state,"review");
  assert.equal(realignHistory(row(text),{frames:[original]}).frames[0].change.state,"blocked");
});
test("explicit lack of verification keeps a literal match under review without a target",() => {
  const text="翻页杆检查报告可能取消了我还没核对";
  const result=realignHistory(row(text),{frames:[frame(text)]},true);
  assert.equal(result.frames[0].change.state,"blocked");
  assert.deepEqual(result.frames[0].change.candidates,[]);
});

test("a named target followed by 照常 is not a cancellation target in an unpunctuated notice",() => {
  const text="取消排风板登记 翻页杆检查报告照常提交";
  assert.equal(historyEvidence(row(text,[event,second]),frame(text)),"conflicting");
  const realCancel={...frame(text),change:{state:"review",candidates:[second.id]}};
  assert.equal(historyEvidence(row(text,[event,second]),realCancel),"named");
});
test("explicit no-change wording blocks a review even if a neighboring item is cancelled",() => {
  const text="翻页杆检查报告并不取消，排风板登记取消";
  const output=realignHistory(row(text,[event,second]),{frames:[frame(text)]},true);
  assert.equal(output.frames[0].change.state,"blocked");
  assert.deepEqual(output.frames[0].change.candidates,[]);
});
test("a clipped cancel frame cannot borrow a title from a neighboring continue instruction",() => {
  const text="取消排风板登记 翻页杆检查报告按原计划提交";
  const cut=text.indexOf(" 翻页");
  const original={...frame(text),span:{s:0,e:cut,text:text.slice(0,cut)}};
  const kept={role:"task",span:{s:cut+1,e:text.length,text:text.slice(cut+1)},fields:[]};
  const out=realignHistory(row(text,[event,second]),{frames:[original,kept]},true);
  assert.equal(out.frames[0].change.state,"blocked");
  assert.equal(out.frames[1],kept);
});
test("no-change wording about another item does not block an explicit reschedule",() => {
  const text="翻页杆检查报告改到周五，排风板登记照常";
  const out=realignHistory(row(text,[event,second]),{frames:[frame(text,"reschedule")]},true);
  assert.equal(out.frames[0].change.state,"review");
  assert.deepEqual(out.frames[0].change.candidates,[event.id]);
});
