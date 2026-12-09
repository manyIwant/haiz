// HAIZ Teach offline cache. A classroom network can drop mid-lesson: once a lesson has opened, it must
// keep working without a network.
// Strategy (v2, lazier than v1):
//   install    precache SHELL only: pages, styles, fonts, runtime, every course text (small)
//   on demand  the page (js/core/offline.js) asks for its own course's assets at once ('haiz-precache'),
//              and for every other course after the page is idle ('haiz-precache-all')
//   fetch      cache first, then stale-while-revalidate for same-origin GETs
// After every entry the worker posts { type: 'haiz-precache-progress', done, total } to all windows;
// the page itself checks Cache Storage with caches.match before it says 已可离线.
const VERSION = 'haiz-teach-v3';
const SHELL = [
  './', 'index.html', 'lesson.html',
  'css/teach.css', 'css/lesson.css',
  'fonts/fonts.css', 'fonts/haiz-serif-400.woff2', 'fonts/haiz-serif-700.woff2', 'fonts/haiz-hand-400.woff2',
  'js/core/store.js', 'js/core/clock.js', 'js/core/plate.js', 'js/core/live.js', 'js/core/ink.js', 'js/core/lesson.js', 'js/core/offline.js',
  'js/ko/registry.js',
  'courses/free-fall.js', 'courses/monotonic.js', 'courses/earth-motion.js', 'courses/cell-membrane.js', 'courses/early-china.js',
];
// what each course loads beyond the shell (heavy assets live here)
const COURSE_ASSETS = {
  'free-fall': ['js/ko/freefall.js', 'js/ko/freefall-model.js'],
  monotonic: ['js/ko/monotonic.js', 'js/ko/monotonic-exact.js'],
  'earth-motion': ['js/ko/earth.js', 'js/ko/earth-model.js', 'vendor/three/three.module.min.js', 'assets/geo/earth-1024.jpg', 'assets/geo/earth-2048.jpg', 'assets/geo/land-1024.png'],
  'cell-membrane': ['js/ko/membrane.js', 'js/ko/membrane-geo.js', 'vendor/three/three.module.min.js'],
  // the Living Book (book.html asks for this group as well as its chapter): its host plus the Gen 2 book
  // engine it reuses from lab/ (procedural, no textures). Kept out of SHELL so lesson.html stays light.
  book: ['book.html', 'css/book.css', 'js/book/host.js', 'js/book/pages.js', 'js/book/sound.js', 'js/book/apparatus.js',
    '../lab/js/stage.js', '../lab/js/book.js', '../lab/js/ink.js', '../lab/js/print.js', 'vendor/three/three.module.min.js', 'js/ko/freefall-model.js'],
  'early-china': ['js/ko/origins.js', 'assets/geo/china-early.json', 'assets/geo/china-relief.jpg'],
};
const ALL = [...new Set([...SHELL, ...Object.values(COURSE_ASSETS).flat()])];
const abs = (u) => new URL(u, self.registration.scope).href;

async function broadcast(msg) {
  const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  cs.forEach((c) => c.postMessage(msg));
}
async function countCached(c) {
  let n = 0;
  for (const u of ALL) if (await c.match(abs(u))) n++;
  return n;
}
// cache a list one entry at a time (so progress is real), skipping what is already there
async function cacheList(list, phase) {
  const c = await caches.open(VERSION);
  for (const u of list) {
    if (!(await c.match(abs(u)))) {
      try { await c.add(abs(u)); } catch (e) { /* offline or 404: the page will show the gap */ }
    }
    await broadcast({ type: 'haiz-precache-progress', phase, url: abs(u), done: await countCached(c), total: ALL.length });
  }
}
// one queue: requests from several tabs never race each other
let queue = Promise.resolve();
const enqueue = (fn) => (queue = queue.then(fn, fn));

self.addEventListener('install', (e) => {
  e.waitUntil(enqueue(() => cacheList(SHELL, 'shell')).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('haiz-teach-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => {
  const d = e.data || {};
  const reply = (msg) => (e.ports && e.ports[0] ? e.ports[0].postMessage(msg) : e.source && e.source.postMessage(msg));
  if (d.type === 'haiz-manifest') {
    reply({ type: 'haiz-manifest', version: VERSION, entries: ALL.map(abs), shell: SHELL.map(abs), courses: Object.fromEntries(Object.entries(COURSE_ASSETS).map(([k, v]) => [k, v.map(abs)])) });
  } else if (d.type === 'haiz-precache') {
    e.waitUntil(enqueue(() => cacheList([...SHELL, ...(COURSE_ASSETS[d.course] || []), ...(d.also || []).flatMap((g) => COURSE_ASSETS[g] || [])], 'course')));
  } else if (d.type === 'haiz-precache-all') {
    e.waitUntil(enqueue(() => cacheList(ALL, 'all')));
  }
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: req.mode === 'navigate' });
    const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
