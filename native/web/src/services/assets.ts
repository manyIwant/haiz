/**
 * AssetPackService: optional resources that live outside the APK and update on their own.
 *
 * Every file has a size and a sha256 in the manifest; nothing is used until the bytes on disk
 * match. Nothing large downloads without the student pressing a button that shows the size first.
 * Paused downloads resume. Deleting a pack only switches the matching feature back to its
 * fallback (OCR → type the text, Lite → rules only), never breaks the app.
 *
 * Storage: Android → files/packs/ via the HaizAssets plugin (resumable, verified, atomic move).
 * Browser → Cache Storage, verified with WebCrypto before it is kept.
 */
import { isNative } from "../platform/native";
import { HaizAssets } from "../platform/infer";
import TWIN from "./twin-pack";

export type PackId = "ocr" | "lite" | "deep" | "twin3d";
export type PackFile = { path: string; bytes: number; sha256: string; urls: string[] };
export type Pack = {
  id: PackId; name: string; what: string; version: string; license: string; source: string;
  files: PackFile[]; runtimeMB: number; platforms: ("android" | "web")[]; fallback: string;
  /** not yet published: shown honestly, cannot be installed */
  pending?: string;
  /** mirrors holding byte-identical copies; ranked by a quick probe before each install */
  mirrors?: Mirror[];
};
/** one download source for a whole pack: a base URL, and how a pack path maps onto it */
export type Mirror = { id: string; label: string; base: string; flat?: boolean };
export type PackState = { id: PackId; state: "absent" | "downloading" | "paused" | "verifying" | "ready" | "failed" | "unavailable"; received: number; total: number; error?: string; version?: string };

const REL = "https://github.com/manyIwant/haiz/releases/download/haiz-intel-assets-v1/";
/** the web preview ships its packs next to the page (never inside the APK) */
const local = (f: string) => new URL(`lab-assets/${f}`, typeof document !== "undefined" ? document.baseURI : "http://localhost/").href;
const file = (name: string, bytes: number, sha256: string): PackFile => ({ path: name, bytes, sha256, urls: isNative() ? [REL + name] : [local(name), REL + name] });

export function manifest(): Pack[] {
  return [
    {
      id: "ocr", name: "文字识别", what: "截图、通知照片、纸质通知里的文字，在手机上识别，不上传。", version: "ppocr-v4-mobile",
      license: "Apache-2.0", source: "PaddleOCR PP-OCRv4 mobile，RapidOCR 的 ONNX 封装",
      files: [
        file("ppocr-v4-mobile-det.onnx", 4745517, "d2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9"),
        file("ppocr-v4-mobile-rec.onnx", 10857958, "48fc40f24f6d2a207a2b1091d3437eb3cc3eb6b676dc3ef9c37384005483683b"),
        file("ppocr-v4-mobile-keys.txt", 26249, "28b2362ad4ab2dc38769aa72feb535e3a9ddb3fd2a7585a05920e6393b1dc7f7"),
      ],
      runtimeMB: 60, platforms: ["android", "web"], fallback: "不装也能用：图片无法自动读字，可以手动输入或粘贴文字。",
    },
    {
      id: "lite", name: "轻量理解", what: "帮规则补全时间、地点、提交对象和适用对象，INT8 量化，几十 MB。", version: "uie-nano-int8",
      license: "Apache-2.0", source: "PaddleNLP UIE-nano，导出为 ONNX 后 INT8 动态量化",
      files: LITE_FILES, runtimeMB: 120, platforms: ["android", "web"], fallback: "不装也能用：只用规则理解，复杂通知会多几处需要你确认。",
      pending: LITE_FILES.length ? undefined : "已在实验室测评（UIE-nano INT8，17 MB）：在 165 条测试样本上没有比规则更准，所以暂不开放下载，免得白占空间。",
    },
    {
      id: "twin3d", name: "三维校园", what: "画境里的三维校园：建筑模型、纹理和光照数据，和以前装在安装包里的是同一批文件，一字节不改。不装时画境照常显示绘画，只是没有三维建筑。", version: TWIN.version,
      license: "HAIZ 项目自有资源", source: `仓库 twin/assets/runtime（提交 ${TWIN.commit.slice(0, 7)}）`,
      files: TWIN.files.map((f) => ({ path: f.path, bytes: f.bytes, sha256: f.sha256, urls: [] })), runtimeMB: 0, platforms: ["android"],
      fallback: "不装也能用：画境显示原来的绘画和二维校园，三维建筑不出现。",
      mirrors: TWIN_MIRRORS,
    },
    {
      id: "deep", name: "深度理解", what: "本机小语言模型，只在复杂通知、你主动要求时运行；只提出建议，必须通过校验。", version: "qwen3-0.6b-mnn-int4",
      license: "Apache-2.0", source: "Qwen3-0.6B，阿里 MNN 官方转换（taobao-mnn）",
      files: [], runtimeMB: 700, platforms: ["android"], fallback: "不装也能用：规则 + 轻量理解覆盖日常通知。",
      pending: "需要 APK 内置 MNN 推理库，本轮实验版先在实验室测评；手机端结果出来后再决定是否开放。",
    },
  ];
}
/** the same 82 files, from several places; jsDelivr is pinned to the commit, so its copy cannot change */
const JSD = (host: string) => `https://${host}/gh/manyIwant/haiz@${TWIN.commit}/${TWIN.sourceDir}/`;
const TWIN_MIRRORS: Mirror[] = [
  { id: "jsd-gcore", label: "jsDelivr（Gcore 节点）", base: JSD("gcore.jsdelivr.net") },
  { id: "jsd-fastly", label: "jsDelivr（Fastly 节点）", base: JSD("fastly.jsdelivr.net") },
  { id: "jsd-cdn", label: "jsDelivr", base: JSD("cdn.jsdelivr.net") },
  { id: "site", label: "haiz.space", base: `https://haiz.space/${TWIN.sourceDir}/` },
  { id: "release", label: "GitHub Releases", base: `https://github.com/manyIwant/haiz/releases/download/haiz-pack-twin3d-${TWIN.version}/`, flat: true },
];
const mirrorUrl = (m: Mirror, path: string) => m.base + (m.flat ? path.split("/").join("--") : path);

/** orders mirrors by how fast each answers a small file on this network right now (failures go last,
 *  they are still tried: a probe can fail where a download works, e.g. no CORS on release assets) */
export async function rankMirrors(p: Pack, timeoutMs = 5000): Promise<{ mirror: Mirror; ms: number | null }[]> {
  const probe = p.files.find((f) => f.path === "manifest.json") ?? p.files.reduce((a, b) => (a.bytes <= b.bytes ? a : b));
  const res = await Promise.all((p.mirrors ?? []).map(async (m) => {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeoutMs); const t0 = performance.now();
    try { const r = await fetch(mirrorUrl(m, probe.path), { signal: ac.signal, cache: "no-store" }); if (!r.ok) throw 0; const b = await r.arrayBuffer(); if (b.byteLength !== probe.bytes) throw 0; return { mirror: m, ms: Math.round(performance.now() - t0) }; }
    catch { return { mirror: m, ms: null }; } finally { clearTimeout(t); }
  }));
  return res.sort((a, b) => (a.ms ?? 1e9) - (b.ms ?? 1e9));
}
let lastRank: { mirror: Mirror; ms: number | null }[] = [];
export const mirrorRank = () => lastRank;

/** filled from the lab's published export once UIE passes its benchmark */
const LITE_FILES: PackFile[] = [];

export const packBytes = (p: Pack) => p.files.reduce((s, f) => s + f.bytes, 0);
export const fmtMB = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

/* ------------------------------------------------------------ state */
const states = new Map<PackId, PackState>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export function onPacks(f: () => void) { subs.add(f); return () => void subs.delete(f); }
export function packState(id: PackId): PackState { return states.get(id) ?? { id, state: "absent", received: 0, total: 0 }; }
const set = (s: PackState) => { states.set(s.id, s); emit(); };

const CACHE = "haiz-packs-v1";
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function sha256(b: ArrayBuffer) { return hex(await crypto.subtle.digest("SHA-256", b)); }
const cacheKey = (f: PackFile) => `https://packs.haiz.local/${f.sha256}/${f.path}`;

/** checks what is already on disk (call at start and after changes) */
export async function refresh(): Promise<void> {
  for (const p of manifest()) {
    if (p.pending || !p.platforms.includes(isNative() ? "android" : "web")) { set({ id: p.id, state: "unavailable", received: 0, total: packBytes(p), error: p.pending ?? "此平台暂不支持" }); continue; }
    const cur = states.get(p.id);
    if (cur && (cur.state === "downloading" || cur.state === "verifying")) continue;
    let have = 0, partial = 0;
    for (const f of p.files) {
      if (isNative()) { const s = await HaizAssets.stat({ path: `${p.id}/${f.path}` }).catch(() => ({ exists: false, bytes: 0, partial: 0 })); if (s.exists && s.bytes === f.bytes) have += f.bytes; else partial += s.partial; }
      else if (typeof caches !== "undefined") { const r = await (await caches.open(CACHE)).match(cacheKey(f)); if (r) have += f.bytes; }
    }
    const total = packBytes(p);
    set({ id: p.id, state: have === total ? "ready" : have + partial > 0 ? "paused" : "absent", received: have + partial, total, version: have === total ? p.version : undefined });
  }
}

const aborts = new Map<PackId, AbortController>();

/** the student pressed 下载 (after seeing the size). Resumes where it stopped. */
export async function install(id: PackId): Promise<void> {
  const p = manifest().find((x) => x.id === id)!;
  if (p.pending) throw new Error(p.pending);
  const total = packBytes(p);
  let done = 0;
  set({ id, state: "downloading", received: 0, total });
  try {
    if (p.mirrors?.length) {
      lastRank = await rankMirrors(p);
      const order = lastRank.map((r) => r.mirror);
      for (const f of p.files) f.urls = order.map((m) => mirrorUrl(m, f.path));
    }
    if (isNative()) {
      const h = await HaizAssets.addListener("progress", (e) => { if (e.id.startsWith(id + "/")) set({ id, state: "downloading", received: done + e.received, total }); });
      try {
        for (const f of p.files) {
          let ok = false, last = "";
          for (const url of f.urls) {
            try { const r = await HaizAssets.download({ id: `${id}/${f.path}`, url, path: `${id}/${f.path}`, sha256: f.sha256, bytes: f.bytes }); if (r.state === "paused") { set({ id, state: "paused", received: done, total }); return; } ok = true; break; }
            catch (e) { last = (e as Error).message; }
          }
          if (!ok) throw new Error(last || "下载失败");
          done += f.bytes;
        }
      } finally { void h.remove(); }
      // an update keeps every unchanged file (same path + sha256 → verified in place, not downloaded
      // again); files the new version no longer lists are removed afterwards
      await HaizAssets.prune({ dir: id, keep: p.files.map((f) => f.path) }).catch(() => {});
    } else {
      const ac = new AbortController(); aborts.set(id, ac);
      const cache = await caches.open(CACHE);
      for (const f of p.files) {
        if (await cache.match(cacheKey(f))) { done += f.bytes; continue; }
        let buf: ArrayBuffer | null = null, last = "";
        for (const url of f.urls) {
          try { buf = await fetchBytes(url, ac.signal, (n) => set({ id, state: "downloading", received: done + n, total })); break; }
          catch (e) { if (ac.signal.aborted) { set({ id, state: "paused", received: done, total }); return; } last = (e as Error).message; }
        }
        if (!buf) throw new Error(last || "下载失败");
        set({ id, state: "verifying", received: done + f.bytes, total });
        if (buf.byteLength !== f.bytes || (await sha256(buf)) !== f.sha256) throw new Error(`${f.path} 校验不通过，已丢弃`);
        await cache.put(cacheKey(f), new Response(buf));
        done += f.bytes;
      }
    }
    set({ id, state: "ready", received: total, total, version: p.version });
  } catch (e) {
    set({ id, state: "failed", received: done, total, error: (e as Error).message });
  } finally { aborts.delete(id); }
}

export async function pause(id: PackId) { if (isNative()) for (const f of manifest().find((x) => x.id === id)!.files) await HaizAssets.pause({ id: `${id}/${f.path}` }).catch(() => {}); aborts.get(id)?.abort(); }

export async function remove(id: PackId): Promise<number> {
  const p = manifest().find((x) => x.id === id)!;
  let freed = 0;
  for (const f of p.files) {
    if (isNative()) freed += (await HaizAssets.remove({ path: `${id}/${f.path}` }).catch(() => ({ freed: 0 }))).freed;
    else if (await (await caches.open(CACHE)).delete(cacheKey(f))) freed += f.bytes;
  }
  droppers.get(id)?.();
  set({ id, state: "absent", received: 0, total: packBytes(p) });
  return freed;
}

/** a feature that holds a pack's model in memory registers how to let go of it on delete */
const droppers = new Map<PackId, () => void>();
export function onRemove(id: PackId, f: () => void) { droppers.set(id, f); }

/** one installed file: a path for the native engine, bytes for the web one */
export async function packFile(id: PackId, path: string): Promise<{ path?: string; bytes?: ArrayBuffer }> {
  const p = manifest().find((x) => x.id === id)!;
  const f = p.files.find((x) => x.path === path)!;
  if (isNative()) return { path: (await HaizAssets.stat({ path: `${id}/${f.path}` })).abs };
  const r = await (await caches.open(CACHE)).match(cacheKey(f));
  if (!r) throw new Error(`${p.name} 资源包未安装`);
  return { bytes: await r.arrayBuffer() };
}

export async function usage(): Promise<{ packsBytes: number; freeBytes?: number }> {
  if (isNative()) return HaizAssets.usage().catch(() => ({ packsBytes: 0 }));
  let packsBytes = 0;
  for (const p of manifest()) if (packState(p.id).state === "ready") packsBytes += packBytes(p);
  const est = await navigator.storage?.estimate?.().catch(() => undefined);
  return { packsBytes, freeBytes: est?.quota && est.usage !== undefined ? est.quota - est.usage : undefined };
}

async function fetchBytes(url: string, signal: AbortSignal, onp: (n: number) => void): Promise<ArrayBuffer> {
  const r = await fetch(url, { signal });
  if (!r.ok || !r.body) throw new Error(`下载失败 ${r.status}`);
  const rd = r.body.getReader(); const parts: Uint8Array[] = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onp(n); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out.buffer;
}
