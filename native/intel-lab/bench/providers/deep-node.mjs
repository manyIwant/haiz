/** Deep provider for the bench: a chat model through Transformers.js (ONNX Runtime, CPU). */
import { SYSTEM, userPrompt, parseModelJson } from "../../../web/src/intel/deep/prompt.ts";

export async function nodeDeepProvider(model, o = {}) {
  const { AutoTokenizer, AutoModelForCausalLM, env } = await import("@huggingface/transformers");
  if (process.env.HAIZ_LOCAL_MODELS) { env.localModelPath = process.env.HAIZ_LOCAL_MODELS; env.allowRemoteModels = false; }
  const dtype = process.env.HAIZ_DEEP_DTYPE || "q4";
  const t0 = performance.now();
  const tokenizer = await AutoTokenizer.from_pretrained(model);
  const lm = await AutoModelForCausalLM.from_pretrained(model, { dtype, device: "cpu" });
  const loadMs = performance.now() - t0;
  console.log(`[deep] ${model} ${dtype} loaded in ${loadMs.toFixed(0)} ms`);
  let first = true;
  return {
    tier: "deep", id: `${model.split("/").pop()} ${dtype}`, loadMs, ready: () => true,
    run: async (text, ctx, draft) => {
      const t1 = performance.now();
      const msgs = [{ role: "system", content: SYSTEM }, { role: "user", content: userPrompt(text, ctx) + " /no_think" }];
      const inputs = tokenizer.apply_chat_template(msgs, { add_generation_prompt: true, return_dict: true, enable_thinking: false });
      const out = await lm.generate({ ...inputs, max_new_tokens: o.maxNew ?? 320, do_sample: false, repetition_penalty: 1.05 });
      const n = inputs.input_ids.dims[1];
      const gen = out.slice(null, [n, null]);
      const textOut = tokenizer.batch_decode(gen, { skip_special_tokens: true })[0];
      const ms = performance.now() - t1;
      if (first) { console.log("[deep] first output:", textOut.slice(0, 400)); first = false; }
      return { raw: parseModelJson(textOut), ms, tokens: gen.dims[1], cold: false };
    },
  };
}
