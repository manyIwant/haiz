// Measures what HAIZ Teach downloads and what the service worker precaches.
// usage: node tools/measure-cache.mjs [--sw path/to/other-sw.js] [--no-sw-test]
//
//   1. first page load: lesson.html?c=free-fall in Chromium with service workers blocked,
//      counting every byte the page itself requests (served from teach/ by a local http server)
//   2. per course: the same for every course
//   3. precache lists read from sw.js: eager (install) bytes, per-course bytes, all-entries total;
//      with --sw, the same for another sw.js (e.g. the previous version) for a before/after table
//   4. real service worker run: SW allowed, watchOffline() from js/core/offline.js on a test element;
//      records the flag text over time, the bytes really in Cache Storage after the course precache
//      and after the idle precache, then goes offline and reopens two courses from the cache.
// Bytes are uncompressed file sizes (gzip sizes in brackets for reference).
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const otherSw = args.includes('--sw') ? args[args.indexOf('--sw') + 1] : null;
const COURSES = ['free-fall', 'monotonic', 'earth-motion', 'cell-membrane', 'early-china'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

const fileOf = (u) => path.join(ROOT, u === './' || u === '' ? 'index.html' : u.replace(/^\.\//, ''));
const size = (u) => fs.statSync(fileOf(u)).size;
const gz = (u) => zlib.gzipSync(fs.readFileSync(fileOf(u))).length;
const sum = (list, f = size) => list.reduce((a, u) => a + f(u), 0);
const kb = (b) => `${(b / 1024).toFixed(1)} KB`;
const both = (list) => `${kb(sum(list))}（gzip ${kb(sum(list, gz))}），${list.length} 个文件`;

function readSw(file) {
  const src = fs.readFileSync(file, 'utf8');
  const noop = () => {};
  const ctx = { self: { addEventListener: noop, registration: { scope: 'http://x/' }, clients: {} }, caches: {}, location: { origin: 'http://x' }, URL, Promise, fetch: noop };
  return vm.runInNewContext(`${src}\n;({ VERSION, SHELL, COURSE_ASSETS: typeof COURSE_ASSETS === 'undefined' ? null : COURSE_ASSETS })`, ctx);
}
const norm = (list) => [...new Set(list.map((u) => (u === './' ? 'index.html' : u)))];

// ---------------------------------------------------------------- server (counts bytes per page)
let log = [];
const server = http.createServer((q, r) => {
  let u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (u.endsWith('/')) u += 'index.html';
  // the repository root is served (as on GitHub Pages), so the book's '../lab/js/*' entries resolve
  const REPO = path.dirname(ROOT), f = path.join(REPO, u);
  if (!f.startsWith(REPO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  const body = fs.readFileSync(f);
  log.push({ path: u.replace(/^\/teach\//, '').replace(/^\//, '../'), bytes: body.length });
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  r.end(body);
});
await new Promise((res) => server.listen(0, '127.0.0.1', res));
const BASE = `http://127.0.0.1:${server.address().port}/teach/`;
const browser = await chromium.launch();

async function pageLoad(course) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  log = [];
  await p.goto(`${BASE}lesson.html?c=${course}`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => window.__teach && window.__teach.inst, null, { timeout: 20000 });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForLoadState('networkidle');
  await p.waitForTimeout(1500);
  const files = [...new Map(log.map((x) => [x.path, x])).values()];
  await ctx.close();
  return files;
}

const out = [];
const say = (s = '') => { out.push(s); console.log(s); };

// ---------------------------------------------------------------- 1 + 2
const loads = {};
for (const c of COURSES) loads[c] = await pageLoad(c);
const ff = loads['free-fall'];
say('## 1. 首次打开 lesson.html?c=free-fall（Chromium，禁用 service worker，页面自己请求的全部文件）');
say(`${kb(ff.reduce((a, x) => a + x.bytes, 0))}（gzip ${kb(sum(ff.map((x) => x.path), gz))}），${ff.length} 个请求`);
ff.forEach((x) => say(`  ${x.path.padEnd(36)} ${kb(x.bytes)}`));
say();
say('## 2. 每门课首次打开时页面自己请求的字节');
for (const c of COURSES) say(`  ${c.padEnd(14)} ${both(loads[c].map((x) => x.path))}`);
const union = [...new Set(COURSES.flatMap((c) => loads[c].map((x) => x.path)))];
say(`  五门课合计（去重）  ${both(union)}`);
say();

// ---------------------------------------------------------------- 3
function report(label, file) {
  const sw = readSw(file);
  const shell = norm(sw.SHELL);
  const per = sw.COURSE_ASSETS ? Object.fromEntries(Object.entries(sw.COURSE_ASSETS).map(([k, v]) => [k, norm(v)])) : null;
  const all = norm([...shell, ...(per ? Object.values(per).flat() : [])]);
  say(`## 3${label}. 预缓存清单 · ${path.relative(ROOT, file) || file} · ${sw.VERSION}`);
  say(`  安装时立即缓存（SHELL）            ${both(shell)}`);
  if (per) {
    for (const c of COURSES) {
      const own = per[c] || [];
      const eager = norm([...shell, ...own]);
      say(`  打开 ${c.padEnd(14)} 立即缓存   ${both(eager)}；其中本课专属 ${both(own)}`);
    }
    say(`  空闲后再缓存其余课程（以 free-fall 为当前课）  ${both(all.filter((u) => !norm([...shell, ...per['free-fall']]).includes(u)))}`);
  }
  say(`  全部预缓存条目合计                  ${both(all)}`);
  const missing = union.filter((u) => !all.includes(u));
  const unused = all.filter((u) => !union.includes(u));
  say(`  页面请求了但不在预缓存清单里：${missing.length ? missing.join('，') : '无'}`);
  say(`  在清单里但本次五门课都没有请求：${unused.length ? unused.join('，') : '无'}`);
  if (per) for (const c of COURSES) {
    const need = loads[c].map((x) => x.path).filter((u) => !norm([...shell, ...(per[c] || [])]).includes(u));
    if (need.length) say(`  ⚠ ${c} 页面请求了但不在“SHELL + 本课”里：${need.join('，')}`);
  }
  say();
  return { shell, per, all };
}
if (otherSw) report('a', path.resolve(otherSw));
const cur = report(otherSw ? 'b' : '', path.join(ROOT, 'sw.js'));

// ---------------------------------------------------------------- 4 real service worker
if (!args.includes('--no-sw-test')) {
  say('## 4. 真实 service worker：watchOffline() 的显示与 Cache Storage 实际字节');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const t0 = Date.now();
  await p.goto(`${BASE}lesson.html?c=free-fall`);
  await p.waitForFunction(() => window.__teach && window.__teach.inst, null, { timeout: 20000 });
  await p.evaluate(async () => {
    const el = document.createElement('span'); el.id = 'net-test'; document.body.appendChild(el);
    const { watchOffline } = await import('./js/core/offline.js');
    window.__off = watchOffline(el, { course: 'free-fall' });
    window.__offLog = [];
    let last = '';
    setInterval(() => { if (el.textContent !== last) { last = el.textContent; window.__offLog.push([Math.round(performance.now()), last]); } }, 20);
  });
  const cacheBytes = () => p.evaluate(async () => {
    const names = await caches.keys(); let bytes = 0, n = 0;
    for (const nm of names) { const c = await caches.open(nm); for (const k of await c.keys()) { n++; bytes += (await (await c.match(k)).arrayBuffer()).byteLength; } }
    return { names, n, bytes };
  });
  await p.waitForFunction(() => window.__off && window.__off.state().courseTotal > 0 && window.__off.state().courseDone === window.__off.state().courseTotal, null, { timeout: 60000 });
  const afterCourse = await cacheBytes();
  const tCourse = Date.now() - t0;
  await p.waitForFunction(() => document.getElementById('net-test').textContent === '已可离线', null, { timeout: 120000 });
  const tAll = Date.now() - t0;
  const afterAll = await cacheBytes();
  const st = await p.evaluate(() => window.__off.state());
  const flagLog = await p.evaluate(() => window.__offLog);
  say(`  本课缓存完成：${(tCourse / 1000).toFixed(1)} s 时 Cache Storage 有 ${afterCourse.n} 项，${kb(afterCourse.bytes)}（${afterCourse.names.join(', ')}）`);
  say(`  显示“已可离线”：${(tAll / 1000).toFixed(1)} s 时 Cache Storage 有 ${afterAll.n} 项，${kb(afterAll.bytes)}；state = ${JSON.stringify(st)}`);
  say(`  标签变化（页面时间 ms → 文本）：${flagLog.map(([t, s]) => `${t} ${s}`).join(' · ')}`);
  // offline: reopen this course and another one from the cache
  await ctx.setOffline(true);
  for (const c of ['free-fall', 'monotonic', 'earth-motion']) {
    await p.goto(`${BASE}lesson.html?c=${c}`);
    const ok = await p.waitForFunction(() => window.__teach && window.__teach.inst, null, { timeout: 15000 }).then(() => true, () => false);
    const label = ok ? await p.evaluate(async (c) => {
      const el = document.createElement('span'); document.body.appendChild(el);
      const { watchOffline } = await import('./js/core/offline.js');
      const w = watchOffline(el, { course: c });
      await new Promise((r) => setTimeout(r, 1500)); await w.refresh();
      return el.textContent;
    }, c) : '—';
    say(`  断网后打开 ${c}：${ok ? '课程正常打开' : '打不开'}；标签：${label}`);
  }
  if (errs.length) say(`  页面错误：${errs.slice(0, 3).join(' | ')}`);
  await ctx.close();
  say();
}

await browser.close();
server.close();
if (args.includes('--write')) fs.writeFileSync(args[args.indexOf('--write') + 1], out.join('\n') + '\n');
