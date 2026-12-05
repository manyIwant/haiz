"""Compile 300 authored scenarios into the Unified scoring format, preserving each history thread."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from prepare import prepare, data


def fixture():
    counter = 0
    groups = Counter()
    category = None
    for line in (HERE / "independent.txt").read_text(encoding="utf-8").splitlines():
        if line.startswith("# "):
            category = line[2:]
            continue
        if not line.strip():
            continue
        if category is None:
            raise ValueError("Each scenario must belong to a category")
        groups[category] += 1
        counter += 1
        ident=f"s{counter:03}"
        if category=="连续与历史变更":
            first_actor, follow_actor, first, follow, expected = line.split("\t")
            if expected not in {"yes","no"}:
                raise ValueError(f"Unknown history expectation on {ident}")
            yield (ident+"a",ident,"连续消息","standard",first_actor,"no","-",first)
            yield (ident+"b",ident,"历史变更","standard",follow_actor,ident+"a" if expected=="yes" else "no","-",follow)
        else:
            actor, subject, annotated = line.split("\t",2) if category=="发信人省略" else (
                "peer" if category=="闲聊" or line.startswith("U ") else "teacher", "-",line)
            style="none" if category in {"多事项","条件","传闻与混合"} and groups[category]%3==0 else "standard"
            yield (ident,ident,category,style,actor,"no",subject,annotated)
    if counter!=300 or list(groups.values())!=[30]*10:
        raise ValueError("Expected 300 scenarios with ten categories of 30")


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("output",type=Path)
    cli.add_argument("--compare",type=Path,nargs="*",default=[])
    args=cli.parse_args()
    with TemporaryDirectory() as tmp:
        table=Path(tmp)/"independent.tsv"
        table.write_text("".join("\t".join(fields)+"\n" for fields in fixture()),encoding="utf-8")
        rows=prepare(table,330)
    normalized={data.norm(r["text"]) for r in rows}
    comparison_count=0
    for file in args.compare:
        with file.open(encoding="utf-8") as stream:
            for line in stream:
                src=json.loads(line)
                body=src.get("text") or src.get("clause")
                if isinstance(body,str):
                    comparison_count+=1
                    if data.norm(body) in normalized:
                        raise ValueError(f"Exact normalized overlap in {file.name}: {src.get('id')}")
    payload="".join(json.dumps(r,ensure_ascii=False,separators=(",",":"))+"\n" for r in rows).encode()
    args.output.write_bytes(payload)
    print(json.dumps({"scenarios":len({r["thread"] for r in rows}),"messages":len(rows),
                      "comparison_records":comparison_count,"sha256":hashlib.sha256(payload).hexdigest()}))


if __name__=="__main__":
    main()
