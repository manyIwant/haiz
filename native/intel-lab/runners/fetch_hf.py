"""Download a Hugging Face repo snapshot (only matching files), print resolved commit, license and sizes."""
import json, os, sys
from huggingface_hub import snapshot_download, HfApi
repo, dest = sys.argv[1], sys.argv[2]
patterns = sys.argv[3].split(",") if len(sys.argv) > 3 else None
info = HfApi().model_info(repo, files_metadata=True)
lic = (info.card_data or {}).get("license") if info.card_data else None
path = snapshot_download(repo, local_dir=dest, allow_patterns=patterns)
files = []
for s in info.siblings:
    if patterns and not any(__import__("fnmatch").fnmatch(s.rfilename, p) for p in patterns):
        continue
    files.append({"file": s.rfilename, "bytes": s.size, "sha256": (s.lfs or {}).get("sha256") if isinstance(s.lfs, dict) else getattr(s.lfs, "sha256", None)})
print("[hf]", json.dumps({"repo": repo, "sha": info.sha, "license": lic, "files": files, "totalMB": round(sum((f["bytes"] or 0) for f in files) / 1048576, 1)}, ensure_ascii=False), flush=True)
