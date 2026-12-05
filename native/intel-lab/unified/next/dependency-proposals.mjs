import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import {gunzipSync, gzipSync} from "node:zlib";
import {overlap, similarity, valid} from "../../../web/src/intel/fusion/types.ts";
import {measure} from "../../fusion/metrics.mjs";

const [dependencyFile, actualFile, segmentFile, proposalFile, metricsFile] = process.argv.slice(2);
if (!metricsFile) throw Error("Usage: dependency-proposals DEPENDENCY.gz ACTUAL.gz STRUCTURE.gz PROPOSALS.gz REPORT.json");
const read = file => JSON.parse(gunzipSync(readFileSync(file)));
const dependency = read(dependencyFile), upstream = read(actualFile), segment = read(segmentFile);
const dontFollow = new Set(["conj", "parataxis", "punct", "cc", "discourse"]);
const roots = new Set(["root", "conj", "parataxis", "advcl", "ccomp", "xcomp"]);
const independent = new Set(["root", "conj", "parataxis"]);
const negative = /不要|别|不用|不必|无须|免做|暂缓|先缓|暂不|不准|勿|无需|请勿/u;
const quoted = /[「『“‘《"]/u;
const cutoff = /[，,；;。！？!?\n]/u;
const whitespace = /^\s*$/u;
const broader = /再|然后|另外|接着|稍后|也要/u;
const task = frame => frame.role === "task";
const enclosed = (child, parent) => child.s >= parent.s && child.e <= parent.e;
const makeSpan = (raw,s,e) => ({s,e,text:raw.slice(s,e)});
const pair = fields => Object.fromEntries(["action","object"].map(type => [type,fields.filter(field => field.type === type)]));
const exactPair = (a,b) => ["action","object"].every(key => a[key].length === 1 && b[key].length === 1 &&
  a[key][0].s === b[key][0].s && a[key][0].e === b[key][0].e);

function nominations(row, words) {
  if (words.some(w => !valid(row.text,w))) throw Error("Invalid Stanza evidence " + row.id);
  const children = words.map((_, i) => words.flatMap((w,j) => w.head === i ? [j] : []));
  const subtree = start => {
    const visited = new Set();
    const queue = [start];
    while (queue.length) {
      const at = queue.pop();
      if (visited.has(at)) continue;
      visited.add(at);
      queue.push(...children[at].filter(j => !dontFollow.has(words[j].rel)));
    }
    return [...visited].map(i => words[i]);
  };
  return words.flatMap((action, i) => {
    if (action.pos !== "VERB" || !roots.has(action.rel) || negative.test(action.text) || quoted.test(action.text)) return [];
    if (action.head != null && negative.test(words[action.head]?.text ?? "")) return [];
    const dependents = children[i].filter(j => words[j].rel === "obj");
    if (dependents.length !== 1) return [];
    const object = words[dependents[0]];
    if (object.s < action.e || cutoff.test(row.text.slice(action.e,object.s))) return [];
    const projected = subtree(dependents[0]).filter(w => w.s >= action.e);
    const operand = makeSpan(row.text,Math.min(...projected.map(w => w.s)),Math.max(...projected.map(w => w.e)));
    const frame = makeSpan(row.text,action.s,operand.e);
    if (!operand.text || cutoff.test(frame.text) || quoted.test(frame.text) ||
        negative.test(frame.text) || children[i].some(j => negative.test(words[j].text))) return [];
    const connector = row.text.slice(Math.max(0,action.s-3),action.e);
    return [{span:frame, role:"task", parent:null,
      fields:[{type:"action", ...makeSpan(row.text,action.s,action.e)}, {type:"object",...operand}],
      nominalIndependent: independent.has(action.rel),
      suggestedIndependent: independent.has(action.rel) || broader.test(connector),
      relation:action.rel, head:action.head}];
  });
}

function supports(original, option) {
  if (!task(original) || !enclosed(option.span,original.span)) return false;
  const important = original.fields.filter(f => f.type === "condition" || f.type === "time");
  return important.every(f => !option.fields.some(e => overlap(f,e))) &&
    whitespace.test(original.span.text.slice(option.span.e - original.span.s).replace(/[。！？；;，,]/gu,""));
}

function applyFieldProbe(out, options, row) {
  return {...out,frames:out.frames.map((frame, i) => {
    const candidates = options.filter(g => supports(frame,g));
    if (candidates.length !== 1) return frame;
    const expected = pair(frame.fields);
    if (expected.action.length || expected.object.length) return frame;
    const {fields} = candidates[0];
    if (fields.some(f => !valid(row.text,f))) return frame;
    return {...frame,fields:[...frame.fields,...fields],action:{owner:i,evidence:fields[0]}};
  })};
}

function report(rows) {
  const n = {messages: rows.length, expectedTasks:0, exactGoldPairs:0, nominations:0, independent:0,
    missedTasks:0, pipelineCandidateRecoverable:0, syntaxCandidateRecoverable:0, exclusiveRecoverable:0,
    unmatchedIndependent:0, freshGroundedFields:0, existingGroundedFields:0, fieldsAfterProbe:0};
  for (const item of rows) {
    const {row,prediction,options,baseline,withFields} = item;
    const expected = row.frames.filter(task);
    n.nominations += options.length;
    n.independent += options.filter(g => g.suggestedIndependent).length;
    n.expectedTasks += expected.length;
    const missed = expected.filter(f => !baseline.frames.some(g => task(g) && similarity(g.span,f) >= .45));
    const matches = (want,g) => task(g) && similarity(g.span,want) >= .45;
    n.unmatchedIndependent += options.filter(g => g.suggestedIndependent && !expected.some(f => matches(f,g))).length;
    n.missedTasks += missed.length;
    n.pipelineCandidateRecoverable += missed.filter(f => prediction.plans.some(p => p.frames.some(g => matches(f,g)))).length;
    n.syntaxCandidateRecoverable += missed.filter(f => options.some(g => g.suggestedIndependent && matches(f,g))).length;
    n.exclusiveRecoverable += missed.filter(f => options.some(g => g.suggestedIndependent && matches(f,g)) &&
      !prediction.plans.some(p => p.frames.some(g => matches(f,g)))).length;
    n.exactGoldPairs += expected.filter(f => options.some(g => exactPair(pair(f.fields),pair(g.fields)))).length;
    n.existingGroundedFields += measure(row,baseline).actions[0];
    n.fieldsAfterProbe += measure(row,withFields).actions[0];
    n.freshGroundedFields += withFields.frames.filter((f,i) => f !== baseline.frames[i]).length;
  }
  return n;
}

const groups = {};
const summary = {};
for (const [name, evidence] of Object.entries(dependency.suites)) {
  const actual = upstream.sets[name], pred = segment.eval[name]?.rows;
  if (!actual || !pred || actual.length !== evidence.length || pred.length !== evidence.length) {
    throw Error("Dependency proposal suites differ");
  }
  const rows = evidence.map((tokens,i) => {
    const {row,outputs} = actual[i];
    const prediction = pred[i];
    if (row.id !== tokens.id || row.id !== prediction.id || row.text !== tokens.text || row.text !== prediction.text) {
      throw Error("Dependency proposal corpus differs " + row.id);
    }
    const baseline = outputs["Local-Edit"];
    const options = nominations(row,tokens.words);
    return {row,baseline,withFields:applyFieldProbe(baseline,options,row),prediction,options};
  });
  groups[name] = rows.map(({prediction,...item}) => item);
  summary[name] = report(rows);
}
const hashes = Object.fromEntries([["dependency",dependencyFile],["actual",actualFile],["segment",segmentFile]]
  .map(([k,v]) => [k,createHash("sha256").update(readFileSync(v)).digest("hex")]));
writeFileSync(proposalFile,gzipSync(JSON.stringify({hashes,summary,groups})+"\n"));
writeFileSync(metricsFile,JSON.stringify({hashes,summary},null,2)+"\n");
console.log(JSON.stringify(summary));
