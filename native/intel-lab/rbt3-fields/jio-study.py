"""Run the optional JioNLP recognizer with the same public fixture set."""
import argparse
from datetime import datetime
import json
from pathlib import Path

import jionlp as jio

p=argparse.ArgumentParser()
p.add_argument("out",type=Path)
args=p.parse_args()
fixtures=json.loads((Path(__file__).parent/"time-fixtures.json").read_text())
now=datetime(2026,11,29,20)
results=[]
for text,span,*_ in fixtures:
    row={"text":text,"expression":span}
    for name,call in (("spans",lambda:jio.ner.extract_time(text,time_base=now)),("knownSpan",lambda:jio.parse_time(span,time_base=now))):
        try:
            row[name]=call()
        except (ValueError,TypeError,AttributeError) as e:
            row[name]={"error":str(e)}
    results.append(row)
args.out.write_text(json.dumps(results,ensure_ascii=False,indent=2,default=str)+"\n")
print(json.dumps({"cases":len(results),"found":sum(isinstance(r["spans"],list) and bool(r["spans"]) for r in results),
                  "exact":sum(isinstance(r["spans"],list) and any(x.get("text")==r["expression"] for x in r["spans"]) for r in results)}))
