// HAIZ Teach offline cache. A classroom network can drop mid-lesson: the runtime, fonts and every
// course are cached on first visit, so a lesson that has opened once keeps working without a network.
// Strategy: precache the shell; afterwards stale-while-revalidate for same-origin GETs.
const VERSION = 'haiz-teach-v1';
const SHELL = [
  './', 'index.html', 'lesson.html',
  'css/teach.css', 'css/lesson.css',
  'fonts/fonts.css', 'fonts/haiz-serif-400.woff2', 'fonts/haiz-serif-700.woff2', 'fonts/haiz-hand-400.woff2',
  'js/core/store.js', 'js/core/clock.js', 'js/core/plate.js', 'js/core/live.js', 'js/core/ink.js', 'js/core/lesson.js',
  'js/ko/registry.js', 'js/ko/freefall.js', 'js/ko/freefall-model.js', 'js/ko/monotonic.js',
  'js/ko/earth.js', 'js/ko/earth-model.js', 'js/ko/membrane.js', 'js/ko/origins.js',
  'courses/free-fall.js', 'courses/monotonic.js', 'courses/earth-motion.js', 'courses/cell-membrane.js', 'courses/early-china.js',
  'vendor/three/three.module.min.js',
  'assets/geo/earth-1024.jpg', 'assets/geo/earth-2048.jpg', 'assets/geo/land-1024.png', 'assets/geo/china-early.json', 'assets/geo/china-relief.jpg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('haiz-teach-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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
