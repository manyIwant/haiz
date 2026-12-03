"""Freeze 20 fictional campus notices, with and without punctuation as authored."""
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

root=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("labels",root.parent/"rbt3-fields/data.py")
mod=importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
unpunctuated={4,6,10,15,18,20}
rows=[]
for line in (root/"diagnostic.txt").read_text().splitlines():
    if not line.strip() or line.startswith("#"):
        continue
    idx=len(rows)+1
    group=f"notice-{idx:02d}"
    row=mod.parse_line(line,group,"dev","none" if idx in unpunctuated else "standard")
    if row.get("events"):
        for event in row["events"]:
            if event["title"].startswith(("物理","化学")):
                event["subject"]=event["title"][:2]
            event["group"]="虚构一班"
    rows.append(row)
assert len(rows)==20 and len({mod.norm(row["text"]) for row in rows})==20
data="".join(json.dumps(r,ensure_ascii=False)+"\n" for r in rows).encode()
Path(sys.argv[1]).write_bytes(data)
print(len(rows),hashlib.sha256(data).hexdigest())
