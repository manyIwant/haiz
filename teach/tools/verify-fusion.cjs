// Drives the membrane fusion simulation in Chromium (Playwright) and prints the mixing index after 40 simulated minutes at several temperatures.
const { chromium } = require('playwright');const fs=require('fs'),path=require('path');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1200,height:800}});
await p.route('http://teach.local/**',r=>{let u=new URL(r.request().url()).pathname;const f=path.join(require('path').resolve(__dirname, '../..'),u);if(!fs.existsSync(f))return r.fulfill({status:404,body:''});r.fulfill({status:200,body:fs.readFileSync(f),headers:{'content-type':f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.html')?'text/html':'application/octet-stream'}})});
await p.goto('http://teach.local/teach/lesson.html?c=cell-membrane');await p.waitForTimeout(800);
for(const T of [37,25,20,15,10]){const r=await p.evaluate(async(T)=>{const L=__lesson;L.store.set({view:{...L.store.get().view,fusion:1,zoom:0},temp:T,fusionReset:Math.random()});for(let i=0;i<40;i++)L.inst.stepFrame(1);return [L.store.get().simT*4,L.inst.mixing()]},T);console.log(T,'°C',r[0].toFixed(0),'min mix',(r[1]*100).toFixed(0)+'%')}
await b.close()})();
