/** HaizInfer: the native ONNX Runtime (Android) and HaizAssets: resource packs on disk. */
import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

type Infer = {
  /** loads (or reuses) a session from an app-private file, or "asset:models/…" for a model shipped in the APK; returns its input / output names */
  load(o: { key: string; path: string; threads?: number }): Promise<{ inputs: string[]; outputs: string[]; loadMs: number; pssBeforeMB: number; pssAfterMB: number }>;
  /** reduce "argmax-last": each output comes back as the arg-max (argmax, int32) and max (b64) of its last axis */
  run(o: { key: string; inputs: { name: string; type: "float32" | "int64"; dims: number[]; b64: string }[]; reduce?: "argmax-last" }): Promise<{ outputs: { name: string; dims: number[]; b64: string; argmax?: string }[]; ms: number }>;
  release(o: { key: string }): Promise<void>;
  /** runtime facts for the diagnostics page */
  info(): Promise<{ ortVersion: string; sessions: string[]; threads: number; pssMB: number; availMB: number; lowMemory: boolean; thermal: number }>;
};
export const HaizInfer = registerPlugin<Infer>("HaizInfer");

export type AssetProgress = { id: string; received: number; total: number; bps: number };
type Assets = {
  /** resumable download into files/packs/<path>, checked against sha256 and size, then moved into place */
  download(o: { id: string; url: string; path: string; sha256: string; bytes: number }): Promise<{ path: string; state: "verified" | "paused" }>;
  pause(o: { id: string }): Promise<void>;
  stat(o: { path: string }): Promise<{ exists: boolean; bytes: number; partial: number; abs: string }>;
  remove(o: { path: string }): Promise<{ freed: number }>;
  usage(): Promise<{ packsBytes: number; freeBytes: number; totalBytes: number }>;
  /** removes files under packs/<dir> that are not listed in keep (a pack update keeps unchanged files) */
  prune(o: { dir: string; keep: string[] }): Promise<{ freed: number }>;
  addListener(e: "progress", f: (p: AssetProgress) => void): Promise<PluginListenerHandle>;
};
export const HaizAssets = registerPlugin<Assets>("HaizAssets");
