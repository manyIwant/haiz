"""Run one OCR configuration over a rendered set and save raw lines (boxes in original-photo pixels).

python3 -I bench/ocr_run.py <img_dir> <config> <out.json> [--prep] [--set dev|test]
config: v4-mobile | v5-mobile | v4-server | v5-server
Records per image: lines [{text, conf, quad}], ms; and for the run: model files + sizes + sha256, peak RSS.
"""
import json, os, sys, time, hashlib, resource
import cv2, numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from preprocess import prep, map_back  # noqa: E402


def engine(cfg):
    from rapidocr import RapidOCR, OCRVersion, ModelType
    ver, mt = cfg.split("-")
    v = {"v4": OCRVersion.PPOCRV4, "v5": OCRVersion.PPOCRV5}[ver]
    m = {"mobile": ModelType.MOBILE, "server": ModelType.SERVER}[mt]
    return RapidOCR(params={"Det.ocr_version": v, "Rec.ocr_version": v, "Det.model_type": m, "Rec.model_type": m,
                            "Global.use_cls": False, "Global.log_level": "error",
                            "EngineConfig.onnxruntime.intra_op_num_threads": 4})


def model_files(cfg):
    import rapidocr
    d = os.path.join(os.path.dirname(rapidocr.__file__), "models")
    ver, mt = cfg.split("-")
    tag = {"v4": "PP-OCRv4", "v5": "PP-OCRv5"}[ver]
    out = []
    for f in sorted(os.listdir(d)):
        if tag in f and mt in f and f.endswith(".onnx"):
            p = os.path.join(d, f)
            out.append({"file": f, "bytes": os.path.getsize(p), "sha256": hashlib.sha256(open(p, "rb").read()).hexdigest()})
    return out


def main():
    img_dir, cfg, out = sys.argv[1:4]
    use_prep = "--prep" in sys.argv
    only = sys.argv[sys.argv.index("--set") + 1] if "--set" in sys.argv else None
    gold = json.load(open(os.path.join(img_dir, "gold.json")))
    t0 = time.perf_counter()
    eng = engine(cfg)
    load_ms = (time.perf_counter() - t0) * 1000
    eng(np.full((64, 256, 3), 255, np.uint8))  # warm-up, not timed
    res = []
    for g in gold:
        if only and g["set"] != only:
            continue
        bgr = cv2.imread(os.path.join(img_dir, g["image"]))
        t = time.perf_counter()
        H, info = np.eye(3), {}
        x = bgr
        if use_prep:
            x, H, info = prep(bgr)
        tp = time.perf_counter()
        r = eng(x)
        te = time.perf_counter()
        lines = []
        if r.boxes is not None:
            for box, txt, sc in zip(r.boxes, r.txts, r.scores):
                q = map_back(H, box) if use_prep else np.float32(box)
                lines.append({"text": txt, "conf": round(float(sc), 4), "quad": [[round(float(a), 1), round(float(b), 1)] for a, b in q]})
        res.append({"image": g["image"], "lines": lines, "prep": info, "ms": {"prep": round((tp - t) * 1000, 1), "ocr": round((te - tp) * 1000, 1)}})
        print(g["image"], len(lines), res[-1]["ms"], flush=True)
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
    json.dump({"config": cfg, "prep": use_prep, "load_ms": round(load_ms), "peak_rss_mb": round(peak), "threads": 4,
               "models": model_files(cfg), "cpu": open("/proc/cpuinfo").read().split("model name")[1].split("\n")[0].strip(": "),
               "results": res}, open(out, "w"), ensure_ascii=False, indent=0)


if __name__ == "__main__":
    main()
