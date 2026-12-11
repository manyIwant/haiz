// For the hybrid test: the formal knowledge points (formula / equation / value) the pipeline found on each
// image, with the photo region that holds them (rows + fragments). node bench/dump_formal.mjs <ocr_run.json> <images,comma> > out.json
import fs from 'node:fs';
import { understand } from '../pipeline/index.mjs';
const [runPath, list] = process.argv.slice(2);
const want = new Set(list.split(','));
const run = JSON.parse(fs.readFileSync(runPath, 'utf8'));
const out = {};
for (const r of run.results) {
  if (!want.has(r.image)) continue;
  const doc = understand(r.lines, { ocr: run.config });
  out[r.image] = doc.knowledge.filter((k) => ['formula', 'equation', 'value'].includes(k.kind)).map((k) => {
    const b = doc.blocks.find((x) => x.id === k.block);
    const pts = [...b.rows.flatMap((x) => x.quad), ...b.frags.flatMap((x) => x.quad)];
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return { id: k.id, kind: k.kind, text: k.text, check: k.check?.status ?? null, flagged: ['mismatch', 'unreadable'].includes(k.check?.status) || k.flags.length > 0, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
}
console.log(JSON.stringify(out));
