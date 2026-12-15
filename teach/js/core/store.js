// HAIZ Teach · shared lesson state.
// One store per lesson. READ, TEACH and EXPLORE all read and write the same object,
// so switching mode never reloads or re-derives anything.
// - set(patch)           shallow-merge into state, notify subscribers with the changed keys
// - bookmark(label)      push a deep copy onto the classroom history (teacher "return to here")
// - restore(i)           go back to any bookmark
// - persist(key)         mirror to localStorage so a dropped network or a refresh keeps the lesson

const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

export function createStore(initial, { persistKey = null, transient = [] } = {}) {
  let state = clone(initial);
  const subs = new Set();
  const marks = [];
  let saveTimer = 0;

  if (persistKey) {
    try {
      const raw = localStorage.getItem(persistKey);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && saved.v === initial.v) {
          state = { ...state, ...saved.state };
          (saved.marks || []).forEach((m) => marks.push(m));
        }
      }
    } catch (e) { /* storage blocked: lesson still works, just not persisted */ }
  }

  const save = () => {
    if (!persistKey) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        const s = { ...state };
        transient.forEach((k) => delete s[k]);
        localStorage.setItem(persistKey, JSON.stringify({ v: initial.v, state: s, marks: marks.slice(-24) }));
      } catch (e) { /* quota or private mode */ }
    }, 250);
  };

  const api = {
    get: () => state,
    set(patch, source = 'user') {
      const changed = [];
      for (const k in patch) {
        if (state[k] !== patch[k]) changed.push(k);
      }
      if (!changed.length) return;
      state = { ...state, ...patch };
      subs.forEach((fn) => fn(state, changed, source));
      save();
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    bookmark(label) {
      const m = { label, at: Date.now(), state: clone(state) };
      transient.forEach((k) => delete m.state[k]);
      marks.push(m);
      save();
      subs.forEach((fn) => fn(state, ['__marks'], 'bookmark'));
      return marks.length - 1;
    },
    marks: () => marks,
    restore(i) {
      const m = marks[i];
      if (!m) return;
      const keep = {};
      transient.forEach((k) => { keep[k] = state[k]; });
      state = { ...clone(m.state), ...keep };
      subs.forEach((fn) => fn(state, Object.keys(state), 'restore'));
      save();
    },
    reset() {
      const keep = {};
      transient.forEach((k) => { keep[k] = state[k]; });
      state = { ...clone(initial), ...keep };
      subs.forEach((fn) => fn(state, Object.keys(state), 'reset'));
      save();
    },
  };
  return api;
}
