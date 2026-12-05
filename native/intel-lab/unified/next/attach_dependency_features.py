"""Attach verified dependency features to the same existing edit candidates."""
import argparse
import gzip
import json
from pathlib import Path

from sequence_crf import fingerprints
from stanza_dependencies import CLAUSE, INDEPENDENT, OBJECT, VERBS, intersects

CUES = {"不","别","不要","不得","不用","不必","无需","禁止","暂缓","暂不","免"}


def describe(frames, tokens):
    features = {"clauseVerbs":0., "independentVerbs":0., "crossedArcs":0.,
                "actionToken":0., "linkedObject":0., "linkedNegation":0., "conditionalArcs":0.}
    if not frames:
        return features
    for frame in frames:
        if frame["role"] != "task":
            continue
        local = {i for i,word in enumerate(tokens) if intersects(frame["span"],word)}
        verbal = {i for i in local if tokens[i]["pos"] in VERBS}
        actions = {i for i in verbal if any(f["type"] == "action" and intersects(tokens[i],f) for f in frame["fields"])}
        features["clauseVerbs"] += int(any(tokens[i]["rel"] in CLAUSE for i in verbal))
        features["independentVerbs"] += int(any(tokens[i]["rel"] in INDEPENDENT for i in verbal))
        features["crossedArcs"] += sum(tokens[i]["head"] not in local and tokens[i]["head"] is not None and
                                       tokens[i]["pos"] != "PUNCT" for i in local) / max(1,len(local))
        features["actionToken"] += int(bool(actions))
        features["linkedObject"] += int(any(tokens[i]["rel"] in OBJECT and tokens[i]["head"] in actions and
                                       any(f["type"] == "object" and intersects(tokens[i],f) for f in frame["fields"]) for i in local))
        features["linkedNegation"] += int(any(tokens[i]["token"] in CUES and
                                           (i in actions or tokens[i]["head"] in actions or
                                            any(tokens[j]["head"] == i and tokens[j]["rel"] == "xcomp" for j in actions))
                                           for i in local))
        features["conditionalArcs"] += int(any(tokens[i]["rel"] in {"mark","advcl"} and any(
            f["type"] == "condition" and intersects(tokens[i],f) for f in frame["fields"]) for i in local))
    return {key: value/len(frames) for key,value in features.items()}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for name in ("edits","dependency","output"):
        cli.add_argument(name,type=Path)
    args = cli.parse_args()
    with gzip.open(args.edits,"rt") as file:
        data = json.load(file)
    with gzip.open(args.dependency,"rt") as file:
        dep = json.load(file)
    for name, entries in data["suites"].items():
        evidence = dep["suites"][name]
        for row, parsed in zip(entries,evidence,strict=True):
            if (row["id"],row["text"]) != (parsed["id"],parsed["text"]):
                raise ValueError("Candidate and dependency text differ")
            for edit in row["edits"]:
                before = describe(edit["before"],parsed["words"])
                after = describe(edit["after"],parsed["words"])
                edit["features"].update({"syntax:"+k: after[k]-before[k] for k in before})
                edit["features"].update({"syntax-result:"+k:v for k,v in after.items()})
    data["lineage"]["syntax"] = fingerprints(args.dependency)
    with gzip.open(args.output,"wt",encoding="utf-8") as file:
        json.dump(data,file,ensure_ascii=False)


if __name__ == "__main__":
    main()
