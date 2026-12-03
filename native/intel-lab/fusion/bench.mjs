import { readFileSync,writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { inspectMessage } from "../../web/src/intel/experiment/inspect.ts";
import { decodeFieldStudy } from "../../web/src/intel/fields/decode.ts";
import { makeContext } from "../../web/src/intel/context.ts";
import { claude,structural } from "../../web/src/intel/fusion/adapters.ts";
import { fuseFields,routeChoice } from "../../web/src/intel/fusion/policy.ts";
import { loadClause } from "../r6/ort.mjs";

const [input,modelDir,configFile,out]=process.argv.slice(2);
const rows=readFileSync(input,"utf8").trim().split("\n").map(JSON.parse).filter((_,i)=>i%3===0);
const config=JSON.parse(readFileSync(configFile)).selected;
const rss=()=>process.memoryUsage().rss/2**20;
const baseRss=rss(), started=performance.now();
const fast=await loadClause();
const fastLoaded={ms:performance.now()-started,rssMiB:rss()};
let deep;
let deepLoad;
const tests=[];
try {
  await inspectMessage(rows[0].text,makeContext({now:"2026-11-29T20:00:00"}),{clause:fast,timeoutMs:8000});
  for (const row of rows) {
    const now=performance.now();
    const ctx=makeContext({now:"2026-11-29T20:00:00",events:row.events,group:row.events?.[0]?.group??"Fusion"});
    const simple=claude("Claude",await inspectMessage(row.text,ctx,{clause:fast,timeoutMs:8000}),ctx,row.sender);
    const use=routeChoice(row.text,simple,undefined,row.sender,config).requested;
    let semantic;
    let loadMs=0;
    if (use) {
      if (!deep) {
        const begin=performance.now();
        deep=await loadClause(modelDir);
        loadMs=performance.now()-begin;
        deepLoad={ms:loadMs,rssMiB:rss()};
      }
      const v=await decodeFieldStudy(row.text,ctx,deep,deep.meta.r10,{source:row.sender});
      semantic=structural(config.deep,v.frames,ctx,0);
    }
    const decision=routeChoice(row.text,simple,semantic,row.sender,config);
    const donors=semantic?[simple,semantic].filter(x=>x!==decision.primary):[];
    fuseFields(row.text,decision.primary,donors,ctx,row.sender);
    tests.push({id:row.id,deep:decision.used,loadMs,ms:performance.now()-now,rssMiB:rss()});
  }
} finally {await fast.sess.release();if (deep) await deep.sess.release();}
function stats(mode) {
  const set=tests.filter(t=>(mode==="all"||t.deep===(mode==="deep"))&&!t.loadMs).map(t=>t.ms).sort((a,b)=>a-b);
  return {n:set.length,p50:set[Math.floor(set.length*.5)],p95:set[Math.ceil(set.length*.95)-1]};
}
const report={platform:process.platform,arch:process.arch,provider:"ONNX Runtime Web WASM, one thread, Node",
  bytes:fast.meta.bytes+(deep?.meta.bytes??0),baseRss,fastLoaded,deepLoad,peakObservedMiB:Math.max(...tests.map(t=>t.rssMiB)),
  warm:{all:stats("all"),fast:stats("fast"),deep:stats("deep")},tests};
writeFileSync(out,JSON.stringify(report,null,2)+"\n");
