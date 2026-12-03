import { readFileSync, writeFileSync } from "node:fs";

const [out,...files]=process.argv.slice(2);
if (!out || !files.length) throw Error("Usage: compare.mjs OUTPUT REPORT [...]");
const reports=files.map(path=>JSON.parse(readFileSync(path,"utf8")));
const joined=Object.assign({},...reports.map(r=>r.rows));
const compact={groups:reports[0].groups,datasets:[...new Set(reports.map(r=>r.dataSha256))],
  rows:Object.fromEntries(Object.entries(joined).map(([name,row])=>[name,{...row.overall,
    noPunctuation:row.byStyle.none?{
      complete:row.byStyle.none.complete,n:row.byStyle.none.n,taskF1:row.byStyle.none.task.f1
    }:null,weights:row.weights}]))};
const grouped=(row)=>new Map([...Map.groupBy(row.rows,r=>r.group)].map(([name,messages])=>[name,
  messages.reduce((n,r)=>n+Number(r.value.complete),0)/messages.length]));
const base=joined["rbt3/actual"];
if (base) {
  const old=grouped(base);
  compact.groupBootstrap={replicates:4000,seed:1847,statistic:"complete rate difference percentage points",rows:{}};
  for (const [name,row] of Object.entries(joined)) {
    if (name==="rbt3/actual"||!name.endsWith("/actual")) continue;
    const lookup=grouped(row);
    if ([...old.keys()].some(key=>!lookup.has(key))) continue;
    const diffs=[...old].map(([key,n])=>lookup.get(key)-n);
    let seed=1847;
    const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const samples=Array.from({length:4000},()=>100*diffs.reduce(n=>n+diffs[Math.floor(rand()*diffs.length)],0)/diffs.length).sort((a,b)=>a-b);
    compact.groupBootstrap.rows[name]={lower:samples[100],upper:samples[3899]};
  }
}
writeFileSync(out,JSON.stringify(compact,null,2)+"\n");
