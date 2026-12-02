import type { TensorIn, TensorOut } from "../../services/ort";
import type { RoleGuess } from "../ml";

export type CharacterMeta = {
  name: string;
  bytes: number;
  sha256: string;
  window: number;
  stride: number;
  vocabulary: Record<string, number>;
  roles: RoleGuess["role"][];
  kinds: NonNullable<RoleGuess["kind"]>[];
  temperature: number;
  threshold: number;
  merge: number;
};
export type CharacterRun = (feeds: TensorIn[]) => Promise<TensorOut[]>;
export type CharacterToken = { char: string; s: number; e: number; id: number };
export const noAdvice = (): RoleGuess => ({ role: "item", p: 0, probs: [] });

export function characterTokens(text: string, meta: CharacterMeta): CharacterToken[] {
  let s = 0;
  return Array.from(text, (char) => {
    let key = char.normalize("NFKC").toLowerCase();
    if (Array.from(key).length !== 1) key = char;
    if (/^\s$/u.test(char) && char !== "\n") key = " ";
    if (/^[0-9]$/.test(key)) key = "0";
    const token = { char, s, e: s + char.length, id: meta.vocabulary[key] ?? 1 };
    s = token.e;
    return token;
  });
}

function probabilities(data: Float32Array, start: number, classes: number) {
  const row = data.subarray(start, start + classes);
  const maximum = Math.max(...row);
  const weights = Array.from(row, (logit) => Math.exp(logit - maximum));
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((weight) => weight / total);
}

export async function predictCharacters(text: string, meta: CharacterMeta, run: CharacterRun) {
  const tokens = characterTokens(text, meta);
  const boundary = new Float32Array(text.length + 1).fill(NaN);
  const roles = new Map<number, RoleGuess>();
  const windows: { start: number; end: number; left: number; right: number }[] = [];
  const overlap = (meta.window - meta.stride) / 2;
  for (let start = 0; start < tokens.length; start += meta.stride) {
    const end = Math.min(start + meta.window, tokens.length);
    windows.push({ start, end, left: start ? start + overlap : 0, right: end < tokens.length ? end - overlap : end });
    if (end === tokens.length) break;
  }
  // Limit the maximum tensor size per bridge call for long or pasted input.
  for (let base = 0; base < windows.length; base += 16) {
    const batch = windows.slice(base, base + 16);
    const ids = new BigInt64Array(batch.length * meta.window);
    batch.forEach((w, row) => {
      for (let i = w.start; i < w.end; i++) ids[row * meta.window + i - w.start] = BigInt(tokens[i].id);
    });
    const outs = await run([{ name: "characters", type: "int64", dims: [batch.length, meta.window], data: ids }]);
    const cut = outs.find((out) => out.name === "boundary_logits")!.data;
    if (cut.length !== ids.length * 2) throw new Error("字符边界输出形状不符");
    const role = outs.find((out) => out.name === "role_logits")?.data;
    const kind = outs.find((out) => out.name === "kind_logits")?.data;
    batch.forEach((w, row) => {
      for (let i = w.left; i < w.right; i++) {
        const at = tokens[i].s;
        const cell = row * meta.window + i - w.start;
        const delta = (cut[2 * cell + 1] - cut[2 * cell]) / meta.temperature;
        if (!Number.isFinite(delta)) throw new Error("字符边界输出无效");
        if (i && !/^\s$/u.test(tokens[i].char)) boundary[at] = 1 / (1 + Math.exp(-delta));
        if (!role || !kind) continue;
        const p = probabilities(role, cell * meta.roles.length, meta.roles.length);
        const k = probabilities(kind, cell * meta.kinds.length, meta.kinds.length);
        const ri = p.indexOf(Math.max(...p)), ki = k.indexOf(Math.max(...k));
        roles.set(at, { role: meta.roles[ri], p: p[ri], probs: p, kind: meta.kinds[ki], kp: k[ki] });
      }
    });
  }
  return { tokens, boundary, roles, windows: windows.length };
}
