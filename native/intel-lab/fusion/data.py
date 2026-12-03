"""Compile hand-authored fictional notices using the existing R10 annotation format."""
import argparse
from collections import Counter
from hashlib import sha256
import importlib.util
import json
from pathlib import Path

root=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("r10_annotations",root.parent/"rbt3-fields/data.py")
annotations=importlib.util.module_from_spec(spec)
spec.loader.exec_module(annotations)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("out",type=Path)
    parser.add_argument("--confirmation",action="store_true")
    args=parser.parse_args()
    rows=[]
    seen=set()
    section=None
    file="confirmation.txt" if args.confirmation else "fixtures.txt"
    for i,line in enumerate((root/file).read_text().splitlines(),1):
        if line.startswith("# "):
            section=line[2:]
            continue
        if not line.strip():
            continue
        group=f"fusion-{section}-{i}"
        first=annotations.parse_line(line,group,section,"standard")
        norm=annotations.norm(first["text"])
        if norm in seen:
            raise ValueError(f"duplicate semantic group {group}")
        seen.add(norm)
        rows.append(first)
        if len(first["frames"])>1:
            rows.append(annotations.parse_line(line,group,section,"none"))
    data="".join(json.dumps(r,ensure_ascii=False)+"\n" for r in rows).encode()
    args.out.write_bytes(data)
    print(json.dumps({"sha256":sha256(data).hexdigest(),"messages":Counter(x["split"] for x in rows),
                      "groups":Counter(s for s,_ in {(x["split"],x["group"]) for x in rows})}))


if __name__=="__main__":
    main()
