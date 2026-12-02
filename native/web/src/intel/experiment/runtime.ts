import { HaizInfer } from "../../platform/infer";
import { HaizNative, isNative } from "../../platform/native";
import { openSession } from "../../services/ort";
import { loadClauseModel, releaseClauseModel } from "../clause";
import { inspectThread, type InspectionOptions, type LabMessage } from "./inspect";
import type { CharacterMeta } from "./characters";

const dir = "models/char-boundary/";
let character: ReturnType<typeof load> | undefined;

async function load() {
  const response = await fetch(dir + "joint.json");
  if (!response.ok) throw new Error("字符模型说明无法加载");
  const meta: CharacterMeta = await response.json();
  const sess = await openSession("char-boundary-experiment", isNative()
    ? { path: "asset:" + dir + "joint.onnx" }
    : { url: dir + "joint.onnx" }, { threads: 1 });
  return { meta, run: sess.run, engine: sess.engine, pss: sess.pss, loadMs: sess.loadMs, release: () => sess.release() };
}

export async function loadCharacter() {
  return character ??= load().catch((error) => { character = undefined; throw error; });
}

export async function releaseCharacter() {
  const loaded = character;
  character = undefined;
  if (loaded) await (await loaded).release();
}

export type LabRoute = "rules" | "r5" | "char" | "heads" | "fusion";

export async function labOptions(route: LabRoute): Promise<InspectionOptions> {
  if (route === "rules") return {};
  if (isNative()) {
    const status = await HaizInfer.info();
    if (status.lowMemory || (status.thermal ?? 0) >= 3) throw new Error("设备内存或温度触发保护，使用 Core");
    // Native ORT can discard an idle session or release it on memory pressure.
    if (!status.sessions.includes("char-boundary-experiment")) await releaseCharacter();
    if (!status.sessions.includes("clause")) await releaseClauseModel();
  }
  return {
    clause: route === "r5" || route === "fusion" ? await loadClauseModel() : undefined,
    character: route !== "r5" ? await loadCharacter() : undefined,
    characterHeads: route === "heads",
    strictExemptions: route !== "r5",
  };
}

export async function diagnose(messages: LabMessage[], route: LabRoute) {
  const before = isNative() ? await HaizNative.info() : undefined;
  await Promise.all([releaseCharacter(), releaseClauseModel()]);
  const cold = performance.now();
  const options = await labOptions(route);
  const coldMs = performance.now() - cold;
  const times: number[] = [];
  let fallback = 0;
  try {
    for (let i = 0; i < 3; i++) {
      const status = isNative() ? await HaizNative.info() : undefined;
      if (status?.lowMemory || (status?.thermal ?? 0) >= 3) throw new Error("设备内存或温度触发保护，已结束诊断");
      for (const result of await inspectThread(messages, options)) {
        times.push(result.ms);
        if (result.fallback) fallback++;
      }
    }
    times.sort((a, b) => a - b);
    const after = isNative() ? await HaizNative.info() : undefined;
    const ort = isNative() && route !== "rules" ? await HaizInfer.info() : undefined;
    return {
      route, before, after, ort, coldMs, n: times.length, fallback,
      engine: options.clause ? isNative() ? "native-ort" : "ort-web" : options.character ? (await loadCharacter()).engine : "core",
      p50Ms: times[Math.floor(times.length * 0.5)], p95Ms: times[Math.floor(times.length * 0.95)],
      models: [options.clause?.meta, options.character?.meta].filter(Boolean).map((m) => ({ name: m!.name, bytes: m!.bytes, sha256: m!.sha256 })),
    };
  } finally {
    await Promise.all([releaseCharacter(), releaseClauseModel()]);
  }
}
