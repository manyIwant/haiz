// Level 3 bench: for every page whose note matches a Teach knowledge object, build the course with
// pipeline/course.mjs, validate it, open it in the unchanged Teach runtime (Chromium via Playwright),
// switch through read → teach → explore, and record errors and whether the object drew anything.
//
// node bench/course_run.mjs <img_dir> <ocr_run.json> <out_dir> [--set test] [--port 8765]
// Needs a static server at the repo root: python3 -m http.server 8765 (started by the caller).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { understand } from '../pipeline/index.mjs';
import { personalize } from '../pipeline/course.mjs';
import { judge } from '../../../../teach-preview/js/ko/monotonic-exact.js';

const [imgDir, runPath, outDir] = process.argv.slice(2);
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const only = arg('--set', null), port = arg('--port', '8765');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../..');
const gold = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(imgDir, 'gold.json'), 'utf8')).map((g) => [g.image, g]));
const run = JSON.parse(fs.readFileSync(runPath, 'utf8'));
fs.mkdirSync(path.join(ROOT, 'native/intel-lab/notes/lab/out'), { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

// What a correct course may take from each sealed page (read off the page content; nothing else is scored).
const EXPECT = {
  t01: { g: 9.79 }, t02: {}, t03: { fn: 'quad', a: -1, hh: 2 }, t04: { fn: 'inv' },
  d01: { g: 9.8, h: 20 }, d02: { fn: 'quad', a: 1, hh: 1 },
};

const bases = {};
async function base(id) { return (bases[id] ||= (await import(path.join(ROOT, 'teach-preview/courses', id + '.js'))).default); }

const browser = await chromium.launch();
const rows = [];
for (const r of run.results) {
  const g = gold[r.image];
  if (!g || (only && g.set !== only)) continue;
  const doc = understand(r.lines, { size: g.size, ocr: run.config, judge });
  const m = doc.objects[0];
  const row = { image: r.image, gold_ko: g.ko ?? null, ko: m?.ko ?? null };
  if (!m) { rows.push(row); continue; }
  const b = await base(m.course);
  const P = personalize(doc, b, { judge });
  row.valid = P.check.ok; row.errors = P.check.errors; row.problems = P.problems; row.notes = P.notes;
  // science: every parameter the note set must equal what the page says
  const exp = EXPECT[g.id];
  const set = {};
  for (const k of ['g', 'h', 'fn', 'a', 'hh', 'kk']) if (P.course.initial[k] !== b.initial[k] && P.course.initial[k] !== undefined) set[k] = P.course.initial[k];
  row.params = set;
  row.science = m.ko !== g.ko ? 'wrong-object' : !exp ? 'n/a' : Object.entries(set).every(([k, v]) => (k in exp ? (typeof v === 'number' ? Math.abs(v - exp[k]) < 1e-6 : v === exp[k]) : k === 'k')) ? 'ok' : 'wrong-param';
  if (!P.check.ok) { rows.push(row); continue; }
  const file = `native/intel-lab/notes/lab/out/${r.image.replace('.jpg', '')}.json`;
  fs.writeFileSync(path.join(ROOT, file), JSON.stringify(P.course));
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (msg) => { if (msg.type() === 'error') errs.push(msg.text()); });
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/native/intel-lab/notes/lab/teach.html?src=/${file}`);
  try { await page.waitForFunction(() => window.__ready, null, { timeout: 15000 }); } catch { errs.push('timeout'); }
  row.open_ms = Date.now() - t0;
  const ready = await page.evaluate(() => window.__ready);
  const drew = async () => page.evaluate(() => {
    const c = document.querySelector('.ko-host canvas');
    if (!c) return 0;
    try { const x = c.getContext('2d'); if (!x) return -1; const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 3] && (d[i] < 200 || d[i + 1] < 200)) n++; return n; } catch { return -1; }
  });
  row.modes = {};
  if (ready === true) {
    await page.waitForTimeout(600);
    row.modes.read = await drew();
    await page.screenshot({ path: path.join(outDir, r.image.replace('.jpg', '-read.png')) });
    for (const mode of ['teach', 'explore']) {
      await page.click(`[data-mode="${mode}"]`).catch((e) => errs.push('click ' + mode));
      await page.waitForTimeout(900);
      row.modes[mode] = await drew();
    }
    row.first_node = await page.evaluate(() => document.querySelector('#shell')?.innerText.includes('你的笔记'));
  }
  row.ran = ready === true && !errs.length && Object.values(row.modes).every((n) => n !== 0);
  row.console = errs.slice(0, 5);
  rows.push(row);
  await page.close();
  console.log(r.image, m.ko, row.valid ? 'valid' : 'INVALID', row.ran ? 'ran' : 'FAILED', row.science, JSON.stringify(set), errs.slice(0, 2).join(' | '));
}
await browser.close();
const withKo = rows.filter((x) => x.ko);
const sum = {
  pages: rows.length, matched: withKo.length, correct_object: withKo.filter((x) => x.ko === x.gold_ko).length,
  valid: withKo.filter((x) => x.valid).length, ran: withKo.filter((x) => x.ran).length,
  science_ok: withKo.filter((x) => x.science === 'ok').length, science_na: withKo.filter((x) => x.science === 'n/a').length,
  wrong_param: withKo.filter((x) => x.science === 'wrong-param').length, wrong_object: withKo.filter((x) => x.science === 'wrong-object').length,
  missed_object: rows.filter((x) => !x.ko && x.gold_ko).length,
};
console.log(JSON.stringify(sum, null, 1));
fs.writeFileSync(path.join(outDir, 'courses.json'), JSON.stringify({ summary: sum, rows }, null, 1));
