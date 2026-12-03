"""Check phrase similarity against the R8 training and development groups."""
import argparse
from collections import Counter
from difflib import SequenceMatcher
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path

spec=spec_from_file_location("haiz_r7_prepare",Path(__file__).resolve().parent.parent/"r7/prepare.py")
prior=module_from_spec(spec)
spec.loader.exec_module(prior)


def main():
    p=argparse.ArgumentParser()
    p.add_argument("records",type=Path)
    p.add_argument("output",type=Path)
    a=p.parse_args()
    rows=prior.read(a.records)
    splits={key:[r for r in rows if r["split"]==key] for key in ("train","dev","holdout")}
    result={}
    for name in ("train","dev"):
        source={prior.norm(r["text"]):r["group"] for r in splits[name]}
        _,index=prior.clusters(splits[name])
        target={prior.norm(r["text"]):r["group"] for r in splits["holdout"]}
        near=[]
        for text,group in target.items():
            candidates=Counter(value for gram in prior.grams(text) for value in index[gram])
            for value,_ in candidates.most_common(25):
                similarity=SequenceMatcher(None,text,value,autojunk=False).ratio()
                if similarity>=.85:
                    near.append({"holdout":group,"source":source[value],"similarity":similarity})
        result[name]={"exact":sorted(set(source)&set(target)),"near":near}
    a.output.write_text(json.dumps(result,indent=2,ensure_ascii=False)+"\n")
    if any(r["exact"] or r["near"] for r in result.values()):
        raise ValueError("Cross-split overlap")


if __name__=="__main__":
    main()
