"""Route A/C comparison: PaddleOCR-VL-0.9B (Apache-2.0) through transformers on CPU.

python3 -I bench/vlm_run.py <model_dir> <img_dir> <out.json> page  [--images a.jpg,b.jpg]
python3 -I bench/vlm_run.py <model_dir> <img_dir> <out.json> formula   (crops every visible formula/equation/value
                                                                          line by its GOLD box: oracle detection)
The model gives text without positions, so page mode is scored by best-matching line, not by place
(see score_vlm.py). Records wall time per call and peak RSS. bf16 weights, 4 threads.
"""
import json, os, sys, time, resource
import torch
from PIL import Image
from transformers import AutoModelForCausalLM, AutoProcessor

model_dir, img_dir, out, mode = sys.argv[1:5]
only = None
if "--images" in sys.argv:
    only = set(sys.argv[sys.argv.index("--images") + 1].split(","))
torch.set_num_threads(4)
t0 = time.perf_counter()
model = AutoModelForCausalLM.from_pretrained(model_dir, trust_remote_code=True, torch_dtype=torch.bfloat16).eval()
proc = AutoProcessor.from_pretrained(model_dir, trust_remote_code=True)
load_ms = (time.perf_counter() - t0) * 1000
PROMPT = {"page": "OCR:", "formula": "Formula Recognition:"}[mode]


def ask(img):
    msgs = [{"role": "user", "content": [{"type": "image", "image": img}, {"type": "text", "text": PROMPT}]}]
    inp = proc.apply_chat_template(msgs, tokenize=True, add_generation_prompt=True, return_dict=True, return_tensors="pt")
    t = time.perf_counter()
    with torch.inference_mode():
        o = model.generate(**inp, max_new_tokens=1024 if mode == "page" else 160, do_sample=False, use_cache=True)
    txt = proc.batch_decode(o[:, inp["input_ids"].shape[1]:], skip_special_tokens=True)[0]
    return txt, (time.perf_counter() - t) * 1000, int(o.shape[1] - inp["input_ids"].shape[1])


gold = json.load(open(os.path.join(img_dir, "gold.json")))
res = []
for g in gold:
    if only and g["image"] not in only:
        continue
    img = Image.open(os.path.join(img_dir, g["image"])).convert("RGB")
    if mode == "page":
        txt, ms, n = ask(img)
        res.append({"image": g["image"], "text": txt, "ms": round(ms), "tokens": n})
        print(g["image"], round(ms), n, repr(txt[:80]), flush=True)
    else:
        for li, l in enumerate(g["lines"]):
            if l["kind"] not in ("formula", "equation", "value") or any(r["visible"] != "full" for r in l["rows"]):
                continue
            xs = [r["box"][0] for r in l["rows"]] + [r["box"][2] for r in l["rows"]]
            ys = [r["box"][1] for r in l["rows"]] + [r["box"][3] for r in l["rows"]]
            pad = 6
            crop = img.crop((max(0, min(xs) - pad), max(0, min(ys) - pad), min(img.width, max(xs) + pad), min(img.height, max(ys) + pad)))
            txt, ms, n = ask(crop)
            res.append({"image": g["image"], "line": li, "kind": l["kind"], "gold": l["flat"], "text": txt, "ms": round(ms), "tokens": n})
            print(g["image"], li, round(ms), repr(l["flat"]), "→", repr(txt), flush=True)
peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
weights = sum(os.path.getsize(os.path.join(model_dir, f)) for f in os.listdir(model_dir) if f.endswith(".safetensors"))
json.dump({"model": "PaddleOCR-VL-0.9B", "mode": mode, "dtype": "bf16", "threads": 4, "load_ms": round(load_ms), "peak_rss_mb": round(peak),
           "weights_mb": round(weights / 1e6), "results": res}, open(out, "w"), ensure_ascii=False, indent=0)
