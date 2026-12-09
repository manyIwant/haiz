// HAIZ Teach · the "已可离线" flag, made honest.
//
//   import { watchOffline } from './offline.js';
//   const off = watchOffline(document.querySelector('#net'));       // course read from ?c=
//   off.state()  → { status, done, total, courseDone, courseTotal }
//   off.refresh() re-checks Cache Storage now;  off.dispose() stops watching.
//
// It registers sw.js (idempotent), asks the worker for its precache manifest, then counts the entries
// that are really in Cache Storage with caches.match. Text shown in el:
//   已可离线              every precache entry is in Cache Storage
//   正在缓存 n/m          n of m entries are in Cache Storage (updated on every worker progress message)
//   离线 · 课程可继续     offline, and this course's entries are all cached
//   离线 · 本课未缓存完   offline, and some of this course's entries are missing
//   在线 / 离线           no service worker (file:// or an old browser)
// Precache order: this course at once, every other course after the page is idle.
// el gets data-state = ready | caching | offline | offline-partial | online, and class 'off' when offline.

export function watchOffline(el, { course = new URLSearchParams(location.search).get('c'), swUrl = 'sw.js', idleTimeout = 8000, also = [] } = {}) {
  let manifest = null, disposed = false, checking = null, again = false;
  const st = { status: 'online', done: 0, total: 0, courseDone: 0, courseTotal: 0 };
  const sw = 'serviceWorker' in navigator && location.protocol !== 'file:' && typeof caches !== 'undefined';

  function render() {
    if (disposed || !el) return;
    const online = navigator.onLine;
    let text, state;
    if (!online) {
      const courseOk = manifest && st.courseTotal > 0 && st.courseDone === st.courseTotal;
      text = courseOk ? '离线 · 课程可继续' : sw && manifest ? '离线 · 本课未缓存完' : '离线';
      state = courseOk || !(sw && manifest) ? 'offline' : 'offline-partial';
    } else if (!sw || !manifest) {
      text = '在线'; state = 'online';
    } else if (st.done === st.total) {
      text = '已可离线'; state = 'ready';
    } else {
      text = `正在缓存 ${st.done}/${st.total}`; state = 'caching';
    }
    st.status = state;
    el.textContent = text;
    el.dataset.state = state;
    el.classList.toggle('off', !online);
    if (manifest) el.title = `离线缓存 ${st.done}/${st.total} 项（本课 ${st.courseDone}/${st.courseTotal}）· ${manifest.version}`;
  }

  async function count() {
    if (!manifest) return;
    const has = async (u) => !!(await caches.match(u, { cacheName: manifest.version }));
    const flags = await Promise.all(manifest.entries.map(has));
    st.total = manifest.entries.length;
    st.done = flags.filter(Boolean).length;
    const mine = new Set([...manifest.shell, ...(manifest.courses[course] || []), ...also.flatMap((g) => manifest.courses[g] || [])]);
    const idx = manifest.entries.map((u, i) => (mine.has(u) ? i : -1)).filter((i) => i >= 0);
    st.courseTotal = idx.length;
    st.courseDone = idx.filter((i) => flags[i]).length;
  }
  // coalesce bursts of progress messages into at most one check in flight plus one queued
  function refresh() {
    if (checking) { again = true; return checking; }
    checking = count().catch(() => {}).then(() => { render(); checking = null; if (again) { again = false; return refresh(); } });
    return checking;
  }

  // ask the active worker; an older worker that does not answer times out (null)
  function ask(worker, msg, ms = 3000) {
    return new Promise((resolve) => {
      const ch = new MessageChannel();
      const t = setTimeout(() => resolve(null), ms);
      ch.port1.onmessage = (e) => { clearTimeout(t); resolve(e.data); };
      worker.postMessage(msg, [ch.port2]);
    });
  }

  const onNet = () => { render(); if (navigator.onLine) refresh(); };
  const onMsg = (e) => { if (e.data && e.data.type === 'haiz-precache-progress') refresh(); };
  window.addEventListener('online', onNet);
  window.addEventListener('offline', onNet);
  render();

  let started = false;
  async function start(reg) {
    const worker = reg && reg.active;
    if (!worker || disposed || started) return;
    const m = await ask(worker, { type: 'haiz-manifest' });
    if (!m || started) return; // old worker: wait for the new one (controllerchange)
    started = true;
    manifest = m;
    await refresh();
    if (!navigator.onLine) return;
    worker.postMessage({ type: 'haiz-precache', course, also });
    const later = () => !disposed && worker.postMessage({ type: 'haiz-precache-all' });
    const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(later, { timeout: idleTimeout }) : setTimeout(later, 2000));
    document.readyState === 'complete' ? idle() : window.addEventListener('load', idle, { once: true });
  }
  const onController = () => navigator.serviceWorker.ready.then(start);
  if (sw) {
    navigator.serviceWorker.addEventListener('message', onMsg);
    navigator.serviceWorker.addEventListener('controllerchange', onController);
    navigator.serviceWorker.register(swUrl).then(() => navigator.serviceWorker.ready).then(start).catch(() => render());
  }

  return {
    state: () => ({ ...st }),
    refresh,
    dispose() {
      disposed = true;
      window.removeEventListener('online', onNet);
      window.removeEventListener('offline', onNet);
      if (sw) { navigator.serviceWorker.removeEventListener('message', onMsg); navigator.serviceWorker.removeEventListener('controllerchange', onController); }
    },
  };
}
