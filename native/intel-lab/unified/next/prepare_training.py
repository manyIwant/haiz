"""Append new development-only annotations to the original R9 replay corpus."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent))
from prepare import data


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("original",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--exclusions",type=Path,nargs="+",required=True)
    p.add_argument("--extra",type=Path,action="append",default=[],
                   help="Append an independently authored training and dev file")
    opts=p.parse_args()
    def rows(path):
        return [json.loads(s) for s in path.read_text().splitlines() if s.strip()]
    original=rows(opts.original)
    protected={data.norm(r["text"]) for path in opts.exclusions for r in rows(path)}
    seen={data.norm(r["text"]) for r in original}
    extra=[]
    authored=[HERE/"structure-train.txt",*opts.extra]
    for i,line in enumerate(line for path in authored for line in path.read_text().splitlines()):
        if line.startswith("# "):
            split=line[2:]
        elif line.strip():
            row=data.parse_line(line,f"unified-continual-{i}",split,"none" if i%2 else "standard")
            for frame in row["frames"]:
                for field in frame["fields"]:
                    if field["type"]=="exemption":
                        field["type"]="negative"
                frame["fields"]=[f for f in frame["fields"] if f["type"]!="location"]
            key=data.norm(row["text"])
            if key in seen or key in protected:
                raise ValueError(f"Duplicate research annotation {i}")
            seen.add(key)
            if row.get("events"):
                for e in row["events"]:
                    e["group"]="R9"
            extra.append(row)
    holdout_collisions=protected & {data.norm(r["text"]) for r in original if r["split"]=="train"}
    if holdout_collisions:
        raise ValueError("Earlier training corpus overlaps protected evaluation inputs")
    out="".join(json.dumps(row,ensure_ascii=False)+"\n" for row in original+extra).encode()
    opts.output.write_bytes(out)
    print(json.dumps({"extra":len(extra),"train":sum(r["split"]=="train" for r in extra),
                      "dev":sum(r["split"]=="dev" for r in extra),"sha256":hashlib.sha256(out).hexdigest()}))

if __name__=="__main__":
    main()
