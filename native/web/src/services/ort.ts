/**
 * One way to run an ONNX model, two engines. On Android the native ONNX Runtime (HaizInfer
 * plugin: its own thread, CPU threads capped so rendering keeps the big cores, sessions released
 * when idle). In a browser ONNX Runtime Web (WebAssembly). Callers pass typed arrays and get typed
 * arrays back; they never know which engine ran.
 */
import { isNative } from "../platform/native";
import { HaizInfer } from "../platform/infer";

export type TensorIn = { name: string; type: "float32" | "int64"; dims: number[]; data: Float32Array | BigInt64Array | number[] };
/** with reduce "argmax-last": data holds the max of the last axis, argmax its index, dims drop the last axis */
export type TensorOut = { name: string; dims: number[]; data: Float32Array; argmax?: Int32Array };
export type RunOpts = { reduce?: "argmax-last" };
export interface OrtSession { key: string; engine: "native-ort" | "ort-web"; inputNames: string[]; outputNames: string[]; loadMs: number; /** native only: process PSS around the load, MB */ pss?: { before: number; after: number }; run(inputs: TensorIn[], o?: RunOpts): Promise<TensorOut[]>; release(): Promise<void> }

const b64 = (buf: ArrayBuffer) => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };

let webOrt: Promise<typeof import("onnxruntime-web")> | null = null;
async function ortWeb() {
  return (webOrt ??= import("onnxruntime-web/wasm").then((m: any) => {
    const ort = m.default ?? m;
    ort.env.wasm.wasmPaths = new URL("ort/", document.baseURI).href;
    ort.env.wasm.numThreads = (globalThis as any).crossOriginIsolated ? Math.min(2, navigator.hardwareConcurrency || 2) : 1;
    return ort;
  }));
}

/** `source` is a file path on the phone (native) or bytes / URL in a browser */
export async function openSession(key: string, source: { path?: string; bytes?: ArrayBuffer; url?: string }, o: { threads?: number } = {}): Promise<OrtSession> {
  const t0 = performance.now();
  if (isNative() && source.path) {
    const r = await HaizInfer.load({ key, path: source.path, threads: o.threads ?? 2 });
    return {
      key, engine: "native-ort", inputNames: r.inputs, outputNames: r.outputs, loadMs: performance.now() - t0, pss: { before: r.pssBeforeMB, after: r.pssAfterMB },
      async run(inputs, ro = {}) {
        const out = await HaizInfer.run({ key, reduce: ro.reduce, inputs: inputs.map((t) => ({ name: t.name, type: t.type, dims: t.dims, b64: b64((t.data instanceof Float32Array || t.data instanceof BigInt64Array ? t.data : t.type === "int64" ? BigInt64Array.from((t.data as number[]).map(BigInt)) : Float32Array.from(t.data as number[])).buffer as ArrayBuffer) })) });
        return out.outputs.map((x) => ({ name: x.name, dims: x.dims, data: new Float32Array(unb64(x.b64)), argmax: x.argmax ? new Int32Array(unb64(x.argmax)) : undefined }));
      },
      release: () => HaizInfer.release({ key }),
    };
  }
  const ort = await ortWeb();
  const bytes = source.bytes ?? (source.url ? await (await fetch(source.url)).arrayBuffer() : null);
  if (!bytes) throw new Error("模型文件不可用");
  const s = await ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  return {
    key, engine: "ort-web", inputNames: [...s.inputNames], outputNames: [...s.outputNames], loadMs: performance.now() - t0,
    async run(inputs, ro = {}) {
      const feeds: Record<string, any> = {};
      for (const t of inputs) feeds[t.name] = new ort.Tensor(t.type, t.data instanceof Float32Array || t.data instanceof BigInt64Array ? t.data : t.type === "int64" ? BigInt64Array.from((t.data as number[]).map(BigInt)) : Float32Array.from(t.data as number[]), t.dims);
      const out = await s.run(feeds);
      return s.outputNames.map((n: string) => { const t = { name: n, dims: [...out[n].dims], data: out[n].data as Float32Array }; return ro.reduce ? argmaxLast(t) : t; });
    },
    release: () => s.release(),
  };
}

/** the same reduction the native side does, for the web engine */
export function argmaxLast(t: TensorOut): TensorOut {
  const C = t.dims[t.dims.length - 1], n = t.data.length / C;
  const idx = new Int32Array(n), val = new Float32Array(n);
  for (let r = 0; r < n; r++) { let b = 0, v = -Infinity; for (let c = 0; c < C; c++) { const x = t.data[r * C + c]; if (x > v) { v = x; b = c; } } idx[r] = b; val[r] = v; }
  return { name: t.name, dims: t.dims.slice(0, -1), data: val, argmax: idx };
}
