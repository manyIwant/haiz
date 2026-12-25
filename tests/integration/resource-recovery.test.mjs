import test from 'node:test';
import assert from 'node:assert/strict';
import { withinBudget, retryAsset, readAsset } from '../../lanren/map/resource-recovery.mjs';

test('a complete GET returns original bytes unchanged', async () => {
  const bytes = Uint8Array.of(1, 2, 3, 4);
  const result = await readAsset('asset.png', undefined, 'default', async () =>
    new Response(bytes, { headers: { 'content-length': '4', 'content-type': 'image/png' } }));
  assert.deepEqual(new Uint8Array(result.bytes), bytes);
  assert.equal(result.type, 'image/png');
});

test('unexpected 206 and truncated 200 cannot be accepted', async () => {
  await assert.rejects(readAsset('asset.png', undefined, 'default', async () =>
    new Response(Uint8Array.of(1), { status: 206 })), /206/);
  await assert.rejects(readAsset('asset.png', undefined, 'default', async () =>
    new Response(Uint8Array.of(1), { headers: { 'content-length': '4' } })), /Incomplete/);
});

test('encoded response length is not compared to decoded length', async () => {
  const result = await readAsset('asset.png', undefined, 'default', async () =>
    new Response(Uint8Array.of(1), { headers: { 'content-length': '10', 'content-encoding': 'gzip' } }));
  assert.equal(result.bytes.byteLength, 1);
});

test('transport failure retries with cache reload and preserves returned bytes', async () => {
  const caches = [];
  const result = await retryAsset((signal, cache) => readAsset('asset.png', signal, cache, async (_url, opts) => {
    caches.push(opts.cache);
    if (caches.length === 1) throw new TypeError('HTTP/2 stream interrupted');
    return new Response(Uint8Array.of(7, 8, 9));
  }), { label: 'test texture', timeout: 1000 });
  assert.deepEqual(caches, ['default', 'reload']);
  assert.deepEqual(new Uint8Array(result.bytes), Uint8Array.of(7, 8, 9));
});

test('404 does not trigger redundant retry', async () => {
  let attempts = 0;
  await assert.rejects(retryAsset((signal, cache) => readAsset('missing', signal, cache, async () => {
    attempts++;
    return new Response(null, { status: 404 });
  }), { timeout: 1000 }), /404/);
  assert.equal(attempts, 1);
});

test('timeout aborts underlying work', async () => {
  let captured;
  await assert.rejects(withinBudget(signal => {
    captured = signal;
    return new Promise(() => {});
  }, 20, 'model'), /model timed out/);
  assert.equal(captured.aborted, true);
});

test('parent abort stops work and prevents retry', async () => {
  const parent = new AbortController();
  let attempts = 0;
  const job = retryAsset(signal => {
    attempts++;
    assert.equal(signal.aborted, false);
    parent.abort(new Error('scene cancelled'));
    return new Promise(() => {});
  }, { signal: parent.signal, timeout: 1000 });
  await assert.rejects(job, /scene cancelled/);
  assert.equal(attempts, 1);
});
