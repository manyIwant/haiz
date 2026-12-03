import { createHash } from "node:crypto";
import { mkdirSync,readFileSync,writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeContext } from "../../web/src/intel/context.ts";
import { inspectMessage } from "../../web/src/intel/experiment/inspect.ts";
import { decodeFieldStudy } from "../../web/src/intel/fields/decode.ts";
import { decodeStructure } from "../../web/src/intel/structure/decode.ts";
import { claude,structural } from "../../web/src/intel/fusion/adapters.ts";
import { loadCharacter,loadClause } from "../r6/ort.mjs";
import { openStructure } from "../r7/ort.mjs";

const [input,output,...names]=process.argv.slice(2);
if (!output||!names.length) throw Error("Usage: capture DATA OUT ID=PATH ...");
const data=readFileSync(input);
const rows=data.toString().trim().split("\n").map(JSON.parse);
mkdirSync(output,{recursive:true});
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
function context(r) {
  return makeContext({now:"2026-11-29T20:00:00",events:r.events,group:r.events?.[0]?.group??"Fusion"});
}

for (const arg of names) {
  const [name,path]=arg.split("=");
  let close=async()=>{}, meta={}, run;
  const startRss=process.memoryUsage().rss, load=performance.now();
  if (name==="Core"||name==="Claude"||name==="R6+Exp4"||name==="RBT3-legacy") {
    const model=name==="Core"?undefined:await loadClause(path);
    const character=name==="R6+Exp4"?await loadCharacter():undefined;
    meta=model?.meta??{};
    close=async()=>{if (model) await model.sess.release();if (character) await character.release();};
    run=async(r,ctx)=>claude(name,await inspectMessage(r.text,ctx,{clause:model,character,timeoutMs:8000}),ctx,r.sender);
  } else if (name==="R7"||name==="R7+Exp4") {
    const model=await openStructure(path);
    const clause=name==="R7+Exp4"?await loadClause():undefined;
    meta=model.meta;
    close=async()=>{await model.release();if(clause)await clause.sess.release();};
    run=async(r,ctx)=>{const v=await decodeStructure(r.text,ctx,model,{source:r.sender,clause});return structural(name,v.selected,ctx,v.ms);};
  } else {
    const model=await loadClause(path);
    meta=model.meta;
    const vocab=readFileSync(join(path,"vocab.txt"));
    if (meta.tokenizerSha256&&meta.tokenizerSha256!==sha(vocab)) throw Error("Vocabulary checksum mismatch");
    close=()=>model.sess.release();
    run=async(r,ctx)=>{
      const began=performance.now();
      const v=await decodeFieldStudy(r.text,ctx,model,meta.r10??null,{source:r.sender});
      return {...structural(name,v.frames,ctx,performance.now()-began),rawFields:v.rawFields};
    };
  }
  const loadMs=performance.now()-load;
  try {
    await run(rows[0],context(rows[0]));
    const predicted={};
    for (const row of rows) predicted[row.id]=await run(row,context(row));
    writeFileSync(join(output,name+".json"),JSON.stringify({data:sha(data),meta,loadMs,
      rssBeforeMiB:startRss/2**20,rssAfterMiB:process.memoryUsage().rss/2**20,predicted}));
    console.log(name,rows.length,Math.round(loadMs),meta.sha256??"rules");
  } finally { await close(); }
}
