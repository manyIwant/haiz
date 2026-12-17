// The browser engine (lab/ocr-web.mjs: the app's PP-OCR code on onnxruntime-web WASM) over a rendered set,
// written in ocr_run.py's format so score_ocr.py / score_notes.mjs read it unchanged.
// node bench/web_ocr_run.mjs <img_dir_url_prefix> <gold.json> <out.json> [--port 8765]
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [prefix, goldPath, out] = process.argv.slice(2);
const port = process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : '8765';
const gold = JSON.parse(fs.readFileSync(goldPath, 'utf8'));
const b = await chromium.launch();
const p = await b.newPage();
await p.goto(`http://127.0.0.1:${port}/native/intel-lab/notes/lab/index.html?models=local`);
const res = await p.evaluate(async ({ images, prefix }) => {
  const ort = await import('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.3/dist/ort.wasm.min.mjs');
  ort.env.wasm.numThreads = 4;
  const { recognize } = await import('./ocr-web.mjs');
  const t0 = performance.now();
  const det = await ort.InferenceSession.create('./models/PP-OCRv6_det_small.onnx');
  const rec = await ort.InferenceSession.create('./models/PP-OCRv6_rec_small.onnx');
  const keys = (await (await fetch('./models/ppocrv6_dict.txt')).text()).replace(/\r/g, '').split('\n');
  const load = performance.now() - t0;
  const out = [];
  for (const name of images) {
    const bmp = await createImageBitmap(await (await fetch(prefix + name)).blob());
    const cv = new OffscreenCanvas(bmp.width, bmp.height); cv.getContext('2d').drawImage(bmp, 0, 0);
    const img = cv.getContext('2d').getImageData(0, 0, bmp.width, bmp.height);
    const r = await recognize(ort, det, rec, keys, img);
    out.push({ image: name, lines: r.lines.map((l) => ({ text: l.text, conf: +l.conf.toFixed(4), quad: l.quad.map((q) => q.map((v) => +v.toFixed(1))) })), prep: {}, ms: { prep: 0, ocr: +(r.ms.det + r.ms.rec).toFixed(1) } });
  }
  return { load, out, mem: performance.memory?.usedJSHeapSize };
}, { images: gold.map((g) => g.image), prefix });
fs.writeFileSync(out, JSON.stringify({ config: 'v6-small-web', prep: false, load_ms: Math.round(res.load), peak_rss_mb: null, threads: 4,
  models: [{ file: 'PP-OCRv6_det_small.onnx', bytes: 9929594 }, { file: 'PP-OCRv6_rec_small.onnx', bytes: 21234383 }], cpu: 'Chromium WASM, 4 threads', results: res.out }));
console.log('done', res.out.length, 'load', Math.round(res.load));
await b.close();
