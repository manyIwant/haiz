// Live words: numbers and choices written inside prose that can be dragged, clicked or keyed.
// <span class="live" data-key="h" data-min="0.5" data-max="20" data-step="0.1" data-digits="1"></span>
// <span class="live pick" data-key="lanes" data-options='[["steel","钢球"],["pingpong","乒乓球"]]'></span>
// Every live word writes to the shared store, so the figure, the bench and the teacher view follow.
export function bindLive(root, store, { onChange, map = {} } = {}) {
  const els = [...root.querySelectorAll('.live[data-key]')];
  const get = (el) => {
    const k = el.dataset.key;
    const s = store.get();
    return map[k] ? map[k].get(s) : s[k];
  };
  const put = (el, val) => {
    const k = el.dataset.key;
    const patch = map[k] ? map[k].set(val, store.get()) : { [k]: val };
    store.set(patch);
    onChange && onChange(k, val);
  };
  const render = () => els.forEach((el) => {
    const val = get(el);
    if (el.classList.contains('pick')) {
      const opts = JSON.parse(el.dataset.options);
      const o = opts.find((o) => String(o[0]) === String(val)) || opts[0];
      el.textContent = o[1];
    } else {
      const k = el.dataset.key;
      el.textContent = map[k] && map[k].fmt ? map[k].fmt(+val) : (+val).toFixed(+(el.dataset.digits || 1));
    }
  });
  els.forEach((el) => {
    el.tabIndex = 0;
    if (el.classList.contains('pick')) {
      el.setAttribute('role', 'button');
      const opts = JSON.parse(el.dataset.options);
      const cycle = (d = 1) => {
        const i = opts.findIndex((o) => String(o[0]) === String(get(el)));
        put(el, opts[(i + d + opts.length) % opts.length][0]);
      };
      el.addEventListener('click', () => cycle(1));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); cycle(1); }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); cycle(-1); }
      });
      el.setAttribute('aria-label', `${el.dataset.label || ''}，点击切换`);
      return;
    }
    el.setAttribute('role', 'slider');
    const min = +el.dataset.min, max = +el.dataset.max, step = +el.dataset.step || 0.1;
    el.setAttribute('aria-valuemin', min); el.setAttribute('aria-valuemax', max);
    el.setAttribute('aria-label', el.dataset.label || el.dataset.key);
    let start = null;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); el.setPointerCapture(e.pointerId);
      start = { x: e.clientX, v: +get(el) };
      el.classList.add('dragging');
    });
    el.addEventListener('pointermove', (e) => {
      if (!start) return;
      const px = (max - min) / 260; // 260 px of travel spans the whole range
      const raw = start.v + (e.clientX - start.x) * px;
      put(el, Math.max(min, Math.min(max, Math.round(raw / step) * step)));
    });
    const end = () => { start = null; el.classList.remove('dragging'); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('keydown', (e) => {
      const d = (e.key === 'ArrowRight' || e.key === 'ArrowUp') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowDown') ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      put(el, Math.max(min, Math.min(max, +(+get(el) + d * step * (e.shiftKey ? 10 : 1)).toFixed(4))));
    });
  });
  render();
  const unsub = store.subscribe(render);
  return { render, dispose: unsub };
}
