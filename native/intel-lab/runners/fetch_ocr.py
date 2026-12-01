"""Find PP-OCR mobile ONNX models (RapidOCR packaging, Apache-2.0) on Hugging Face, download det/rec/keys, print provenance."""
import fnmatch, hashlib, json, os, sys
from huggingface_hub import HfApi, hf_hub_download
dest = sys.argv[1]
os.makedirs(dest, exist_ok=True)
api = HfApi()
found = {}
for repo in ["SWHL/RapidOCR", "RapidAI/RapidOCR"]:
    try:
        info = api.model_info(repo, files_metadata=True)
    except Exception as e:
        print("[ocr] skip", repo, e); continue
    lic = (info.card_data or {}).get("license") if info.card_data else None
    names = [(s.rfilename, s.size) for s in info.siblings]
    print("[ocr] repo", repo, info.sha, "license", lic, "files", len(names))
    for n, sz in names:
        if n.endswith((".onnx", ".txt")) and ("v4" in n.lower() or "v5" in n.lower() or "keys" in n.lower()):
            print("   ", n, sz)
    want = {"det": ["*PP-OCRv4*det*mobile*.onnx", "*ch_PP-OCRv4_det_infer.onnx", "*PP-OCRv4*det*.onnx"],
            "rec": ["*PP-OCRv4*rec*mobile*.onnx", "*ch_PP-OCRv4_rec_infer.onnx", "*PP-OCRv4*rec*.onnx"],
            "keys": ["*ppocr_keys_v1.txt", "*keys*.txt"]}
    for k, pats in want.items():
        if k in found: continue
        for p in pats:
            hit = [n for n, sz in names if fnmatch.fnmatch(n, p) and "server" not in n.lower() and "en_" not in n.lower()]
            if hit:
                f = hf_hub_download(repo, hit[0], local_dir=dest)
                h = hashlib.sha256(open(f, "rb").read()).hexdigest()
                found[k] = {"repo": repo, "rev": info.sha, "license": lic, "file": hit[0], "bytes": os.path.getsize(f), "sha256": h, "local": f}
                break
print("[ocr] RESULT", json.dumps(found, ensure_ascii=False))
json.dump(found, open(os.path.join(dest, "ocr.json"), "w"), ensure_ascii=False, indent=1)
