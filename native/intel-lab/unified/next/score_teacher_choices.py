"""Measure whether a teacher picks a better existing structure on the same frozen inputs."""
import argparse
import gzip
from pathlib import Path
import json
from statistics import median

from teacher_choices import sample, shortlist


def summary(plans):
    stats={}
    for label,selected in plans.items():
        result=[p["result"] for p in selected]
        stats[label]={"n":len(result),"complete":sum(r["complete"] for r in result),
                      "strict":sum(r["labelComplete"] for r in result),
                      "missed":sum(r["fn"] for r in result),"extra":sum(r["fp"] for r in result),
                      "highRiskMessages":sum(r["highRisk"]>0 for r in result)}
    return stats


def main():
    from hashlib import sha256

    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("plans",type=Path)
    cli.add_argument("teacher",type=Path)
    cli.add_argument("output",type=Path)
    args=cli.parse_args()
    with gzip.open(args.plans,"rt") as stream:
        archive=json.load(stream)
    raw=args.teacher.read_bytes()
    run=json.loads(raw)
    specs=Path(__file__).resolve().parent.parent/"product/weights.json"
    spec=json.loads(specs.read_text())[run["variant"]]
    if (run["candidateSha256"]!=sha256(args.plans.read_bytes()).hexdigest() or
        run["choicesSha256"]!=sha256(Path(__file__).with_name("teacher_choices.py").read_bytes()).hexdigest() or
        run["dataSha256"]!=archive["dataSha256"] or run["files"]!={spec["file"]:spec["sha256"]}
        or run["weightBytes"]!=spec["bytes"]):
        raise ValueError("Teacher candidate selection lineage mismatch")
    candidates={r["id"]:r for r in archive["rows"]}
    ids=sample(archive)
    if set(ids)!=set(run["ids"]) or set(ids)!=set(run["predictions"]):
        raise ValueError("Missing results or sampled case assignment does not match")
    paths={"base":[],"teacher":[],"oracle":[]}
    messages=[]
    for id in ids:
        row=candidates[id]
        reply=run["predictions"][id]
        choices=shortlist(row)
        valid=reply.get("parsed") is not None
        selection=reply["parsed"]["choice"] if valid else 0
        if type(selection) is not int or not 0<=selection<len(choices):
            raise ValueError(f"Invalid choice in scored result: {id}")
        plans=[row["candidates"][index] for index,_ in choices]
        base, actual = plans[0],plans[selection]
        oracle=max(plans,key=lambda a:(a["result"]["complete"],a["result"]["labelComplete"],
                                       -a["result"]["highRisk"],-a["result"]["fn"],-a["result"]["fp"]))
        for label,plan in (("base",base),("teacher",actual),("oracle",oracle)):
            paths[label].append(plan)
        messages.append({"id":id,"text":row["text"],"category":row["category"], "options":choices,
                         "selection":selection,"valid":valid,"reply":reply,
                         "base":base["result"],"teacher":actual["result"],"oracle":oracle["result"]})
    result={"scope":"fixed shortlist, existing R9 plans","model":run["model"],"variant":run["variant"],
            "weightBytes":run["weightBytes"],"dataSha256":run["dataSha256"],
            "candidateSha256":run["candidateSha256"],"teacherRunSha256":sha256(raw).hexdigest(),
            "valid":sum(r["valid"] for r in messages),"p50Ms":median(r["reply"]["ms"] for r in messages),
            "peakRssKiB":run["peakRssKiB"],"changed":sum(r["selection"]!=0 for r in messages),
            "lost":[r["id"] for r in messages if r["base"]["complete"] and not r["teacher"]["complete"]],
            "fixed":[r["id"] for r in messages if r["teacher"]["complete"] and not r["base"]["complete"]],
            "summary":summary(paths),"messages":messages}
    args.output.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n")
    print(json.dumps({k:v for k,v in result.items() if k!="messages"},ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
