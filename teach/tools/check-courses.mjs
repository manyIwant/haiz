// Structural check for every course: schema fields, view names, poll steps, live-word keys.
// usage: node tools/check-courses.mjs   (exit 1 on problems)
import { readdirSync } from 'node:fs';
const dir = new URL('../courses/', import.meta.url);
let bad = 0;
const fail = (c, m) => { bad++; console.log(`✗ ${c}: ${m}`); };
for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
  const c = (await import(new URL(f, dir))).default;
  const req = ['schema', 'id', 'subject', 'title', 'kicker', 'textbook', 'object', 'initial', 'views', 'nodes', 'explore', 'simplifications', 'sources'];
  req.forEach((k) => c[k] === undefined && fail(c.id || f, `missing ${k}`));
  if (c.schema !== 'haiz-teach-course/1') fail(c.id, 'schema');
  const views = new Set(Object.keys(c.views));
  let steps = 0;
  c.nodes.forEach((n) => {
    if (!views.has(n.figure.view)) fail(c.id, `${n.id}: figure view ${n.figure.view}`);
    n.teach.forEach((s, i) => { steps++; if (s.view && !views.has(s.view)) fail(c.id, `${n.id}.${i}: view ${s.view}`); if (s.poll && !n.predict) fail(c.id, `${n.id}.${i}: poll without predict`); });
    if (n.predict && (n.predict.answer < 0 || n.predict.answer >= n.predict.options.length)) fail(c.id, `${n.id}: answer index`);
    n.read.join(' ').replace(/data-view="([^"]+)"/g, (_, v) => { if (!views.has(v)) fail(c.id, `${n.id}: act view ${v}`); });
    n.read.join(' ').replace(/data-set='([^']+)'/g, (_, j) => { try { JSON.parse(j); } catch (e) { fail(c.id, `${n.id}: bad data-set ${j}`); } });
  });
  c.explore.views.forEach(([v]) => !views.has(v) && fail(c.id, `explore view ${v}`));
  console.log(`✓ ${c.id}: ${c.nodes.length} nodes, ${steps} teach steps, ${c.nodes.filter((n) => n.predict).length} predictions, ${c.simplifications.length} simplifications, ${c.sources.length} sources`);
}
process.exit(bad ? 1 : 0);
