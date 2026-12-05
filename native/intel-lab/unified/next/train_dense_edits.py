"""Compare dense R9 evidence with the existing numeric edit representation."""
import argparse
from collections import Counter
import gzip
import json
from pathlib import Path

import joblib
import numpy as np
import onnxruntime as ort
from sklearn.decomposition import PCA
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

from contextual_polarity import R9_SHA, bundle, encode
from sequence_crf import canon, fingerprints, utf16_offsets


def load(path):
    with gzip.open(path, "rt", encoding="utf-8") as handle:
        return json.load(handle)


def pool(spans, vectors, offsets):
    chunks = [vectors[offsets[f["span"]["s"]]:offsets[f["span"]["e"]]] for f in spans]
    return np.concatenate(chunks).mean(axis=0) if chunks else np.zeros(vectors.shape[1], dtype=np.float32)


def features(encoder, raw, token_file, options):
    examples, tokens = bundle(raw, token_file)
    if [(e["id"], e["text"]) for e in examples] != [(e["id"], e["text"]) for e in options]:
        raise ValueError("Dense edit candidate bundle differs")
    matrices, uncovered = encode(encoder, tokens)
    if uncovered:
        raise ValueError("Uncovered character in dense edit evidence")
    evidence = []
    for row, matrix, proposals in zip(examples, matrices, options, strict=True):
        mapping = {offset: i for i,offset in enumerate(utf16_offsets(row["text"]))}
        spans = [np.stack((pool(edit["before"], matrix, mapping), pool(edit["after"], matrix, mapping)))
                 for edit in proposals["edits"]]
        evidence.append(spans)
    return evidence


def valuable(a, b):
    return (b["tp"] >= a["tp"] and b["fp"] <= a["fp"] and b["highRisk"] <= a["highRisk"] and
            b["invalid"] <= a["invalid"] and (not a["complete"] or b["complete"]) and
            (b["complete"] > a["complete"] or b["tp"] > a["tp"] or b["fp"] < a["fp"] or b["highRisk"] < a["highRisk"]))


def compose(rows, embeds, state):
    if not sum(map(len, embeds)):
        return np.empty((0, state["classifier"].n_features_in_))
    values = state["vectorizer"].transform([edit["features"] for row in rows for edit in row["edits"]])
    numeric = state["numeric"].transform(values)
    if state["pca"] is None:
        return numeric
    values = np.asarray([span for docs in embeds for span in docs])
    dense = state["pca"].transform(values.reshape(-1, values.shape[-1])).reshape(len(values), 2, -1)
    return np.concatenate((numeric, dense[:, 1] - dense[:, 0], dense[:, 1]), axis=1)


def grouped(rows, scores):
    scores = np.asarray(scores, dtype=np.float64)
    at = 0
    output = []
    for row in rows:
        count = len(row["edits"])
        output.append(scores[at:at + count])
        at += count
    if at != len(scores):
        raise ValueError("Dense edit logits do not align")
    return output


def evaluate(rows, scores, threshold, include=False):
    total = Counter()
    actual = []
    for row, logits in zip(rows, scores, strict=True):
        best = int(np.argmax(logits)) if len(logits) else None
        option = row["edits"][best] if best is not None and threshold is not None and logits[best] >= threshold else None
        old = row["baseline"]
        new = option["scores"] if option else old
        total.update({key: int(new[key]) for key in ("complete","strict","tp","fp","invalid")})
        total.update({"highRisk": int(bool(new["highRisk"])), "lostTrue": max(0, old["tp"] - new["tp"]),
                      "lostComplete": int(old["complete"] and not new["complete"]),
                      "addedRisk": max(0,new["highRisk"]-old["highRisk"]),
                      "changed": int(option is not None), "review": int(row["review"] or option is not None)})
        if include:
            actual.append({"id": row["id"], "source": row["base"], "result": option["result"] if option else row["base"],
                           "selected": best if option else None, "before": old, "after": new, "logits": logits.tolist()})
    return dict(total), actual


def fit_model(fit, fit_emb, dense, regularization):
    vectorizer = DictVectorizer(sparse=False)
    raw = vectorizer.fit_transform([edit["features"] for row in fit for edit in row["edits"]])
    numeric = StandardScaler().fit(raw)
    vector = np.concatenate([item for row in fit_emb for item in row])
    pca = PCA(n_components=12, whiten=True, random_state=817).fit(vector) if dense else None
    state = {"vectorizer": vectorizer, "numeric": numeric, "pca": pca}
    labels = [valuable(row["baseline"], edit["scores"]) for row in fit for edit in row["edits"]]
    state["classifier"] = LogisticRegression(C=regularization, max_iter=500, random_state=817).fit(
        compose(fit,fit_emb,state), labels)
    return state


def lock(fit, fit_emb, dev, dev_emb, dense):
    trials = []
    estimators = {}
    reference, _ = evaluate(dev,[[] for _ in dev],None)
    eligible = []
    for c in (.05,.25,1.):
        state = fit_model(fit,fit_emb,dense,c)
        estimators[c] = state
        logits = grouped(dev,state["classifier"].decision_function(compose(dev,dev_emb,state)))
        for threshold in sorted(set(float(max(row)) for row in logits if len(row))):
            v, _ = evaluate(dev,logits,threshold)
            trials.append({"C":c,"threshold":threshold,"metrics":v})
            if v["lostTrue"] or v["lostComplete"] or v["addedRisk"] or v["invalid"] > reference["invalid"]:
                continue
            delta = (reference["highRisk"]-v["highRisk"],reference["fp"]-v["fp"],v["tp"]-reference["tp"],
                     v["complete"]-reference["complete"])
            if min(delta) >= 0 and max(delta) > 0:
                eligible.append((delta,-v["review"],-c,threshold))
    if not eligible:
        return estimators[.25], None, trials, estimators
    _, _, penalty, threshold = max(eligible)
    return estimators[-penalty], {"C":-penalty,"threshold":threshold}, trials, estimators


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for arg in ("encoder","recipe","history","dev_raw","dev_tokens","evaluation","output"):
        cli.add_argument(arg,type=Path)
    cli.add_argument("--suite", action="append", nargs=3, required=True, metavar=("NAME","RAW","TOKENS"))
    args = cli.parse_args()
    history, evaluation = load(args.history), load(args.evaluation)
    reference = json.loads(args.recipe.read_bytes())
    verified = fingerprints(args.encoder)
    if (reference["r9"] != R9_SHA or verified != reference["graph"] or
            any(source["lineage"]["encoder"] != verified for source in (history,evaluation)) or
            history["lineage"]["locked"] != evaluation["lineage"]["locked"]):
        raise ValueError("Verified encoder and locked selector lineage must match")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    encoder = ort.InferenceSession(str(args.encoder),options,providers=["CPUExecutionProvider"])
    historical = history["suites"]["dev"]
    historical_features = features(encoder,args.dev_raw,args.dev_tokens,historical)
    samples = {split: ([r for r in historical if r["split"] == split],
                      [e for r,e in zip(historical,historical_features,strict=True) if r["split"] == split])
               for split in ("fit","dev")}
    fit, fit_emb = samples["fit"]
    dev, dev_emb = samples["dev"]
    if not fit or not dev or {r["group"] for r in fit} & {r["group"] for r in dev}:
        raise ValueError("Historical partitions overlap or are empty")
    used = {canon(r["text"]) for r in historical}
    actual = {}
    for name, raw, tok in args.suite:
        suite = evaluation["suites"][name]
        if name in actual or any(canon(r["text"]) in used for r in suite):
            raise ValueError("Repeated or overlapping evaluation suite")
        actual[name] = (suite,features(encoder,Path(raw),Path(tok),suite))
    args.output.mkdir(parents=True, exist_ok=False)
    recipe = {"inputs":{key:fingerprints(getattr(args,key)) for key in ("history","dev_raw","dev_tokens","evaluation")},
              "encoder":verified,"seed":817,"models":{}, "frozen":{
                  name:[fingerprints(Path(raw)),fingerprints(Path(tok))] for name,raw,tok in args.suite}}
    for dense in (False,True):
        name = "contextual" if dense else "numeric"
        model, selected, trials, estimators = lock(fit,fit_emb,dev,dev_emb,dense)
        joblib.dump({"selected":selected,"model":model,"alternatives":estimators},args.output / (name+".joblib"))
        scores = {}
        rows = {}
        for suite,(raw,pieces) in actual.items():
            matrix = compose(raw,pieces,model)
            logits = grouped(raw,model["classifier"].decision_function(matrix) if len(matrix) else [])
            scores[suite], rows[suite] = evaluate(raw,logits,selected["threshold"] if selected else None,True)
        recipe["models"][name] = {"selected":selected,"calibration":trials,"scores":scores}
        with gzip.open(args.output / (name+".json.gz"),"wt") as stream:
            json.dump(rows,stream,ensure_ascii=False)
        print(name,selected,scores,flush=True)
    (args.output / "recipe.json").write_text(json.dumps(recipe,indent=2)+"\n")


if __name__ == "__main__":
    main()
