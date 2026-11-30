// Bounded, abortable full-body reads. Retry bypasses a possibly damaged cache entry.
export async function withinBudget(task, ms, label, parent) {
  const controller = new AbortController();
  const abort = () => controller.abort(parent.reason);
  if (parent?.aborted) throw parent.reason;
  parent?.addEventListener('abort', abort, { once: true });
  let timer;
  const stopped = new Promise((_, reject) => {
    controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true });
    timer = setTimeout(() => controller.abort(new Error(label + ' timed out')), ms);
  });
  try {
    return await Promise.race([Promise.resolve().then(() => task(controller.signal)), stopped]);
  } catch (error) {
    controller.abort(error);
    throw error;
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener('abort', abort);
  }
}

export async function retryAsset(task, { signal, attempts = 2, timeout = 20000, label = 'asset' } = {}) {
  for (let n = 0; n < attempts; n++) {
    if (signal?.aborted) throw signal.reason;
    try {
      return await withinBudget(s => task(s, n === 0 ? 'default' : 'reload'), timeout, label, signal);
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      if (n + 1 === attempts || error.permanent) throw error;
      console.warn('HAIZ asset retry', label, error);
      await new Promise(resolve => setTimeout(resolve, 300 * (n + 1)));
    }
  }
}

// A full GET must not be satisfied by an unexpected partial response.
export async function readAsset(url, signal, cache = 'default', fetcher = fetch) {
  const response = await fetcher(url, { signal, cache });
  if (response.status !== 200) {
    const error = new Error('Unexpected HTTP ' + response.status + ' for ' + url);
    error.permanent = response.status === 404 || response.status === 410;
    throw error;
  }
  const bytes = await response.arrayBuffer();
  const length = response.headers.get('content-length');
  const encoding = response.headers.get('content-encoding');
  if (!bytes.byteLength || (length !== null && (!encoding || encoding === 'identity') && Number(length) !== bytes.byteLength)) {
    throw new Error('Incomplete response for ' + url);
  }
  return { bytes, type: response.headers.get('content-type') || '' };
}
