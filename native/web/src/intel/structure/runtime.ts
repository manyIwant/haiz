import { isNative } from "../../platform/native";
import { HaizInfer } from "../../platform/infer";
import { openSession } from "../../services/ort";
import { loadClauseModel } from "../clause";
import { makeContext } from "../context";
import type { KnownEvent } from "../types";
import { decodeStructure, type SourceTrust } from "./decode";
import type { StructureMeta } from "./model";

const path = "models/structure/";
export type StructureRoute = "joint" | "pipeline" | "fusion";
export type StructureMessage = { text: string; at: string; source: SourceTrust };
export type StructureStudent = "joint" | "distilled";
const sessions = new Map<StructureStudent, ReturnType<typeof load>>();

async function load(student: StructureStudent) {
  const response = await fetch(path + student + ".json");
  if (!response.ok) throw Error("R7 模型说明加载失败");
  const meta = await response.json() as StructureMeta;
  const ort = await openSession("r7-" + student, isNative() ? { path: "asset:" + path + student + ".onnx" }
    : { url: path + student + ".onnx" }, { threads: 1 });
  return { meta, run: ort.run, ort };
}

async function model(student: StructureStudent) {
  if (isNative()) {
    const info = await HaizInfer.info();
    if (info.lowMemory || info.thermal >= 3) throw Error("设备内存或温度保护");
    if (!info.sessions.includes("r7-" + student)) sessions.delete(student);
  }
  const cached = sessions.get(student);
  if (cached) return cached;
  const pending = load(student).catch((error) => { sessions.delete(student); throw error; });
  sessions.set(student,pending);
  return pending;
}

export async function runStructure(messages: StructureMessage[], route: StructureRoute, student: StructureStudent) {
  const neural = await model(student);
  const exp4 = route === "fusion" ? await loadClauseModel() : undefined;
  const events: KnownEvent[] = [];
  const results = [];
  const sorted = [...messages].sort((a,b) => a.at.localeCompare(b.at));
  for (const [index, message] of sorted.entries()) {
    const ctx = makeContext({ now: message.at, events, group: "Intelligence Lab" });
    const result = await decodeStructure(message.text, ctx, neural, { mode: route === "pipeline" ? "pipeline" : "joint",
      clause: exp4, source: message.source });
    results.push({ ...result, at: message.at, source: message.source });
    for (const task of result.tasks) {
      const title = task.objects.map((object) => object.text).join("、") || task.title;
      events.push({ id: `消息 ${index+1} · ${title}`, title, kind: task.kind, start: task.time?.value.start,
        group: ctx.group, lastMentionAt: ctx.now.getTime() });
    }
  }
  return { route, student, runtime: neural.ort.engine, loadMs: neural.ort.loadMs, pss: neural.ort.pss, results };
}

export async function releaseStructure() {
  const loaded = [...sessions.values()];
  sessions.clear();
  await Promise.all(loaded.map(async (value) => (await value).ort.release()));
}
