// Run from the repo root before releasing new model assets.
import fs from 'node:fs';
import crypto from 'node:crypto';
const files=JSON.parse(fs.readFileSync('haiz-asset-sw.js','utf8').match(/^const FILES = (.*);$/m)[1]);
let failed=0;
for(const [path,[size,sha]] of Object.entries(files)){
  try{
    const b=fs.readFileSync(path);
    const hash=crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
    if(b.length!==size||hash!==sha)throw new Error('changed');
  }catch(e){console.error(path,e.message);failed++}
}
console.log(Object.keys(files).length+' mirrored paths; '+failed+' mismatch(es)');
if(failed)process.exitCode=1;
