#!/usr/bin/env node
// Deterministic, read-only tracked-file inventory. No network or content fetch.
import { execFileSync } from 'node:child_process';
const ref = process.argv[2] || 'HEAD';
const output = execFileSync('git', ['ls-tree', '-r', '-l', '-z', ref], { maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } });
const files = [];
let missingSizes = 0;
for (const entry of output.toString('utf8').split('\0').filter(Boolean)) {
  const i = entry.indexOf('\t');
  const [mode, type, sha, rawSize] = entry.slice(0, i).trim().split(/\s+/);
  if (type !== 'blob') continue;
  const path = entry.slice(i + 1);
  if (!/^\d+$/.test(rawSize)) { missingSizes++; continue; }
  files.push({ path, mode, sha, bytes: Number(rawSize) });
}
if (missingSizes) throw new Error('Missing blob sizes: ' + missingSizes + '; use a complete clone or the GitHub tree inventory.');
const groups = new Map(), dirs = new Map();
for (const file of files) {
  const key = file.path.split('/')[0];
  dirs.set(key, (dirs.get(key) || 0) + file.bytes);
  if (!groups.has(file.sha)) groups.set(file.sha, []);
  groups.get(file.sha).push(file);
}
const duplicates = [...groups.values()].filter(v => v.length > 1).map(v => ({
  sha: v[0].sha, bytesEach: v[0].bytes, redundantBytes: (v.length - 1) * v[0].bytes,
  paths: v.map(x => x.path).sort()
})).sort((a,b) => b.redundantBytes-a.redundantBytes || a.sha.localeCompare(b.sha));
console.log(JSON.stringify({
  ref, trackedFiles: files.length, logicalBytes: files.reduce((n,x)=>n+x.bytes,0),
  directories: [...dirs.entries()].sort((a,b)=>b[1]-a[1]),
  duplicateGroups: duplicates.length, redundantLogicalBytes: duplicates.reduce((n,x)=>n+x.redundantBytes,0),
  duplicates, files
}, null, 2));
