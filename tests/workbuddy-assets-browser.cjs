// Real Chromium acceptance of the production worker with a deterministic local mirror.
// No external network or credentials are required. Run from repository root.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const { chromium } = require('playwright');
const fixtures = ['lanren/assets/tree.json','twin/data/frame.json'];
const data = Object.fromEntries(fixtures.map(p=>[p,fs.readFileSync(p)]));
let mode='ok', mirrorRequests=[], originRequests=[];
const start = handler => new Promise(resolve=>{
  const server=http.createServer(handler);
  server.listen(0,'127.0.0.1',()=>resolve({server,url:'http://127.0.0.1:'+server.address().port+'/'}));
});
(async()=>{
  const mirror=await start((req,res)=>{
    const p=new URL(req.url,'http://localhost').pathname.slice(1);
    mirrorRequests.push(p);
    res.setHeader('Access-Control-Allow-Origin','*');
    if(mode==='down'){res.writeHead(502);return res.end();}
    if(!data[p]){res.writeHead(404);return res.end();}
    res.setHeader('Content-Type','application/json');
    const body=mode==='bad' && p===fixtures[1]?Buffer.alloc(data[p].length,65):data[p];
    res.end(body);
  });
  const site=await start((req,res)=>{
    const p=new URL(req.url,'http://localhost').pathname.slice(1);
    if(p==='haiz-asset-sw.js'){
      res.setHeader('Content-Type','text/javascript');
      return res.end(fs.readFileSync('haiz-asset-sw.js','utf8').replace(/const SOURCE = '[^']+'/,"const SOURCE = '"+mirror.url+"'"));
    }
    if(p==='assets/js/asset-source.js'){res.setHeader('Content-Type','text/javascript');return res.end(fs.readFileSync(p));}
    if(data[p]){originRequests.push(p);res.setHeader('Content-Type','application/json');return res.end(data[p]);}
    if(p==='api/session'){originRequests.push(p);return res.end('origin-session');}
    res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>HAIZ mirror test</title>');
  });
  let browser;
  const checks=[];
  try{
    browser=await chromium.launch({headless:true});
    async function scenario(kind,run){
      mode=kind;mirrorRequests=[];originRequests=[];
      const ctx=await browser.newContext();
      try{
        const page=await ctx.newPage();
        await page.goto(site.url+'?assets=mirror');
        const ready=await page.evaluate(async()=> (await import('/assets/js/asset-source.js')).prepareAssetMirror());
        assert.equal(ready,true,'worker must control first page');
        const load=async(path)=>page.evaluate(async p=>{const r=await fetch('/'+p);return {status:r.status,source:r.headers.get('X-HAIZ-Asset-Source'),body:await r.text()};},path);
        await run(page,load);
      }finally{await ctx.close();}
    }
    await scenario('ok',async(page,load)=>{
      const first=await load(fixtures[1]);
      assert.equal(first.source,'workbuddy');assert.equal(first.body,data[fixtures[1]].toString());
      const count=mirrorRequests.length;
      const second=await load(fixtures[1]);
      assert.equal(second.source,'workbuddy');assert.equal(mirrorRequests.length,count);assert.equal(originRequests.length,0);
      const api=await load('api/session');assert.equal(api.body,'origin-session');assert(!mirrorRequests.includes('api/session'));
      await page.goto(site.url+'?assets=origin');
      const bypass=await load(fixtures[1]);assert.equal(bypass.source,null);assert(originRequests.includes(fixtures[1]));
      checks.push('verified mirror, cache hit, API isolation, emergency origin override');
    });
    await scenario('bad',async(page,load)=>{
      const value=await load(fixtures[1]);assert.equal(value.source,null);assert.equal(value.body,data[fixtures[1]].toString());
      assert(originRequests.includes(fixtures[1]));const count=mirrorRequests.length;
      await load(fixtures[0]);assert.equal(mirrorRequests.length,count);
      checks.push('same-size hash corruption rejected, original source fallback, circuit breaker');
    });
    await scenario('down',async(page,load)=>{
      const values=await Promise.all(fixtures.map(load));assert(values.every(v=>v.status===200&&v.source===null));
      assert.equal(mirrorRequests.length,1);assert.equal(originRequests.length,2);
      checks.push('HTTP 502 fallback; concurrent requests share one health probe');
    });
    console.log(checks.map(x=>'PASS '+x).join('\n'));
  }finally{if(browser)await browser.close();site.server.close();mirror.server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
