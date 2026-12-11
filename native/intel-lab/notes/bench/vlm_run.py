"""Route A/C comparison: an on-device-class vision-language model through transformers on CPU.

Model: Qwen3-VL-2B-Instruct (Apache-2.0), a class built into transformers (no downloaded model code is run).
PaddleOCR-VL-0.9B was planned too; its transformers path needs trust_remote_code plus torchvision, which
this environment's permission policy refused, so it was not run (REPORT.md).

python3 -I bench/vlm_run.py <model_dir> <img_dir> <out.json> page  [--images a.jpg,b.jpg]
python3 -I bench/vlm_run.py <model_dir> <img_dir> <out.json> formula   (crops every visible formula/equation/value
                                                                          line by its GOLD box: oracle detection)
The model gives text without positions, so page mode is scored by best-matching line, not by place
(see score_vlm.py). Records wall time per call and peak RSS. bf16 weights, 4 threads.
"""
import json, os, sys, time, resource
import torch
from PIL import Image
from transformers import AutoProcessor, Qwen3VLForConditionalGeneration

model_dir, img_dir, out, mode = sys.argv[1:5]
only = None
if "--images" in sys.argv:
    only = set(sys.argv[sys.argv.index("--images") + 1].split(","))
torch.set_num_threads(4)
t0 = time.perf_counter()
model = Qwen3VLForConditionalGeneration.from_pretrained(model_dir, dtype=torch.bfloat16).eval()
# The stock processor also builds a video processor that needs torchvision. Images only need the slow
# (PIL/numpy) image processor, so the model input is assembled here: chat template + the right number
# of <|image_pad|> tokens + pixel values, exactly what Qwen3VLProcessor would produce for one image.
from transformers import AutoTokenizer, Qwen2VLImageProcessor
tok = AutoTokenizer.from_pretrained(model_dir)
ip = Qwen2VLImageProcessor.from_pretrained(model_dir)
load_ms = (time.perf_counter() - t0) * 1000
formal = json.load(open(sys.argv[sys.argv.index("--formal") + 1])) if "--formal" in sys.argv else {}
PROMPT = {"hybrid": "把图中的公式、化学方程式或带单位的数值照原样写成 LaTeX，旁边的中文照原样保留。看不清写 □。只输出结果。", "page": "逐行抄写这张课堂笔记照片上的全部文字，一行对应照片上的一行。公式用 LaTeX 写在 $ 之间。看不清的字写 □，不要补充照片上没有的内容。只输出抄写结果。",
          "formula": "把图中的公式或化学方程式写成 LaTeX，只输出 LaTeX。"}[mode]


def ask(img):
    # Qwen chat format for one user turn with one image (what the model's chat template renders)
    text = f"<|im_start|>user\n<|vision_start|><|image_pad|><|vision_end|>{PROMPT}<|im_end|>\n<|im_start|>assistant\n"
    pv = ip(images=[img], return_tensors="pt")
    n = int(pv["image_grid_thw"].prod()) // (ip.merge_size ** 2)
    text = text.replace("<|image_pad|>", "<|image_pad|>" * n, 1)
    enc = tok(text, return_tensors="pt")
    inp = {"input_ids": enc["input_ids"], "attention_mask": enc["attention_mask"], "pixel_values": pv["pixel_values"], "image_grid_thw": pv["image_grid_thw"]}
    t = time.perf_counter()
    with torch.inference_mode():
        o = model.generate(**inp, max_new_tokens=1024 if mode == "page" else 160, do_sample=False, use_cache=True)
    txt = tok.batch_decode(o[:, inp["input_ids"].shape[1]:], skip_special_tokens=True)[0]
    return txt, (time.perf_counter() - t) * 1000, int(o.shape[1] - inp["input_ids"].shape[1])


gold = json.load(open(os.path.join(img_dir, "gold.json")))
res = []
for g in gold:
    if only and g["image"] not in only:
        continue
    img = Image.open(os.path.join(img_dir, g["image"])).convert("RGB")
    if mode == "page":
        r = min(1.0, 1280 / max(img.size))  # ~1.3k visual tokens at most; keeps CPU prefill bounded
        txt, ms, n = ask(img.resize((round(img.width * r), round(img.height * r))) if r < 1 else img)
        res.append({"image": g["image"], "text": txt, "ms": round(ms), "tokens": n})
        print(g["image"], round(ms), n, repr(txt[:80]), flush=True)
    elif mode == "hybrid":
        # crops come from the PIPELINE's own formula blocks (no gold): what a real hybrid would send
        for k in formal.get(g["image"], []):
            x0, y0, x1, y1 = k["box"]; pad = 10
            crop = img.crop((max(0, x0 - pad), max(0, y0 - pad), min(img.width, x1 + pad), min(img.height, y1 + pad)))
            txt, ms, n = ask(crop)
            res.append({"image": g["image"], "kp": k["id"], "ocr": k["text"], "flagged": k["flagged"], "box": k["box"], "text": txt, "ms": round(ms), "tokens": n})
            print(g["image"], k["id"], round(ms), repr(k["text"]), "→", repr(txt), flush=True)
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
json.dump({"model": "Qwen3-VL-2B-Instruct", "mode": mode, "dtype": "bf16", "threads": 4, "load_ms": round(load_ms), "peak_rss_mb": round(peak),
           "weights_mb": round(weights / 1e6), "results": res}, open(out, "w"), ensure_ascii=False, indent=0)
