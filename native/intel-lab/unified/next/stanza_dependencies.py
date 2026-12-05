"""Capture independently computed Chinese dependency arcs and evaluate task edge coverage."""
import argparse
from collections import Counter
import gzip
import json
from pathlib import Path
from time import perf_counter

import stanza
import torch

from sequence_crf import fingerprints, utf16_offsets

PROCESSORS = {"tokenize":"gsdsimp","pos":"gsdsimp_nocharlm","lemma":"gsdsimp_nocharlm","depparse":"gsdsimp_nocharlm"}
VERBS = {"VERB","AUX"}
OBJECT = {"obj","iobj"}
INDEPENDENT = {"root","conj","parataxis"}
CLAUSE = INDEPENDENT | {"advcl","ccomp","xcomp"}


def collect(row, doc):
    offsets = utf16_offsets(row["text"])
    result = []
    for sentence in doc.sentences:
        first = len(result)
        for word in sentence.words:
            if word.start_char is None or word.end_char is None:
                raise ValueError(f"No exact token offsets in {row['id']}")
            raw = row["text"][word.start_char:word.end_char]
            if "".join(word.text.split()) != "".join(raw.split()):
                raise ValueError(f"Tokenizer offsets differ in {row['id']}")
            result.append({"s": offsets[word.start_char], "e": offsets[word.end_char], "text": raw, "token": word.text, "pos": word.upos,
                           "head": first + word.head - 1 if word.head else None, "rel": word.deprel.split(":")[0]})
    return {"id":row["id"],"text":row["text"],"words":result}


def intersects(a,b):
    return min(a["e"],b["e"]) > max(a["s"],b["s"])


def score(row, dep):
    result = Counter()
    tokens = dep["words"]
    outgoing = {i:[word for word in tokens if word["head"] == i and word["rel"] in OBJECT]
                for i, action in enumerate(tokens) if action["pos"] in VERBS}
    tasks = [f for f in row["frames"] if f["role"] == "task"]
    result["rows"] = 1
    if len(tasks) > 1:
        result["multiRows"] = 1
        result["allTasksClauseVerbs"] = int(all(any(w["pos"] in VERBS and w["rel"] in CLAUSE and intersects(w, f)
                                                    for w in tokens) for f in tasks))
    for frame in tasks:
        for act in (f for f in frame["fields"] if f["type"] == "action"):
            matches = [i for i in outgoing if intersects(act,tokens[i])]
            objects = [f for f in frame["fields"] if f["type"] == "object"]
            result.update({"actions":1,"hasVerb":int(bool(matches)),
                           "hasExactVerb":int(any(act["s"]==tokens[i]["s"] and act["e"]==tokens[i]["e"] for i in matches)),
                           "hasClauseVerb":int(any(tokens[i]["rel"] in CLAUSE for i in matches)),
                           "hasIndependentVerb":int(any(tokens[i]["rel"] in INDEPENDENT for i in matches)),
                           "hasObjectGold":int(bool(objects)),
                           "directObjectInGold":int(any(intersects(a,b) for i in matches for a in outgoing[i] for b in objects))})
    neg_roles = {"negation","defer","conditional_exemption","completed_exemption","requirement","uncertain"}
    for frame in row["frames"]:
        if frame["role"] in neg_roles:
            result.update({"nonTasks":1,"nonTaskVerb":int(any(w["pos"] in VERBS and intersects(w,frame) for w in tokens)),
                           "nonTaskClauseVerb":int(any(w["pos"] in VERBS and w["rel"] in CLAUSE and intersects(w,frame)
                                                       for w in tokens))})
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("models",type=Path)
    cli.add_argument("output",type=Path)
    cli.add_argument("--suite",action="append",nargs=2,required=True,metavar=("NAME","JSONL"))
    args = cli.parse_args()
    torch.set_num_threads(2)
    nlp=stanza.Pipeline("zh-hans",dir=str(args.models),package=None,processors=PROCESSORS, use_gpu=False,
                        download_method=None,verbose=False)
    suites = {}
    scores = {}
    for name, raw in args.suite:
        if name in suites:
            raise ValueError("Duplicate dependency suite")
        rows=[json.loads(line) for line in Path(raw).read_text(encoding="utf-8").splitlines()]
        start=perf_counter()
        parsed = nlp.bulk_process([row["text"] for row in rows])
        options = [collect(row, doc) for row,doc in zip(rows,parsed,strict=True)]
        merged = Counter()
        for row, outline in zip(rows,options,strict=True):
            merged.update(score(row,outline))
        scores[name] = {**merged,"seconds":round(perf_counter()-start,3)}
        suites[name] = options
        print(name,scores[name],flush=True)
    assets = {str(path.relative_to(args.models)):fingerprints(path) for path in sorted((args.models/"zh-hans").rglob("*.pt"))}
    with gzip.open(args.output,"wt",encoding="utf-8") as output:
        json.dump({"model": {"stanza":stanza.__version__,"assets":assets,"processors":PROCESSORS},
                   "suites":suites,"scores":scores,
                   "inputs":{name:fingerprints(Path(raw)) for name,raw in args.suite}},output,ensure_ascii=False)


if __name__ == "__main__":
    main()
