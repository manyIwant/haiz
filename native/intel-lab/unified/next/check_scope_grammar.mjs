import { readFileSync,writeFileSync } from "node:fs";
import { gunzipSync,gzipSync } from "node:zlib";
import { grammarConditions } from "./scope-grammar.mjs";

const [archive,out]=process.argv.slice(2);
if (!out) throw Error("Usage: check_scope_grammar BASELINE.gz OUTPUT.gz");
const data=JSON.parse(gunzipSync(readFileSync(archive)));
const variants={"Condition-Grammar":false,"Condition-Grammar-Action":true};
for (const e of data.examples) {
  const base=e.outputs.Unified;
  for (const [name,allowActionEnd] of Object.entries(variants)) {
    const frames=structuredClone(base.frames);
    const changes=grammarConditions(e.row.text,frames,allowActionEnd);
    for (const {owner,field} of changes) {
      const f=frames[owner];
      const overlaps=(x)=>Math.min(x.e,field.e)>Math.max(x.s,field.s);
      f.fields=f.fields.filter(x=>x.type!=="condition"||!overlaps(x));
      f.fields.push(field);
    }
    e.outputs[name]={...base,name,frames,scopeChanges:changes};
  }
}
writeFileSync(out,gzipSync(JSON.stringify(data)+"\n"));
