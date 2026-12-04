"""Fit candidate-level task acceptance and calibrate only on historical development."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path

import joblib
import numpy as np
import sklearn
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression


def select(features, labels, risks, vectorizer, estimator):
    logits = estimator.decision_function(vectorizer.transform(features))
    # Keep every matched development task. Among valid cutoffs prefer suppressing
    # high-risk mistakes, then other false suggestions, then a wider score margin.
    cutoffs = [-50.0] + sorted(set(float(p + 1e-7) for p in logits if p < -1e-7))
    variants = []
    for threshold in cutoffs:
        dropped = logits < threshold
        if np.any(dropped & labels):
            continue
        variants.append((int(sum(dropped & risks)), int(sum(dropped)), -threshold))
    risk, rejected, negative_threshold = max(variants)
    return -negative_threshold, risk, rejected, logits


def data(rows, lexical):
    items = [(row["id"], item) for row in rows for item in row["candidates"]]
    return (
        [{k: v for k, v in item["features"].items() if lexical or not k.startswith("char/")} for _, item in items],
        np.asarray([item["keep"] for _, item in items], dtype=bool),
        np.asarray([item["risk"] for _, item in items], dtype=bool),
        [(message, item["index"]) for message, item in items],
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("features", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    payload = json.loads(args.features.read_bytes())
    splits = {split: [r for r in payload["rows"] if r["split"] == split] for split in ("train", "dev", "holdout")}
    development = splits["dev"] + splits["holdout"]
    train_groups = {r["group"] for r in splits["train"]}
    train_text = {r["normalized"] for r in splits["train"]}
    if any(r["group"] in train_groups or r["normalized"] in train_text for r in development):
        raise ValueError("Gate training and calibration overlap")
    trials = {}
    estimators = {}
    candidates = []
    for lexical in (False, True):
        train_x, train_y, _, _ = data(splits["train"], lexical)
        dev_x, dev_y, dev_risk, dev_ids = data(development, lexical)
        vectorizer = DictVectorizer()
        x = vectorizer.fit_transform(train_x)
        for c in (.25, 1.0, 4.0):
            name = f"{'lexical' if lexical else 'structure'}-{c:g}"
            estimator = LogisticRegression(C=c, random_state=817, max_iter=500).fit(x, train_y)
            threshold, risk, rejected, logits = select(dev_x, dev_y, dev_risk, vectorizer, estimator)
            trials[name] = {
                "threshold": threshold, "highRiskCandidatesRejected": risk, "falseCandidatesRejected": rejected,
                "coefficients": len(estimator.coef_[0]), "iterations": int(estimator.n_iter_[0]),
                "developmentScores": [{"id": id_, "frame": frame, "logit": float(logit), "keep": bool(keep),
                                       "risk": bool(is_risk)} for (id_, frame), logit, keep, is_risk
                                      in zip(dev_ids, logits, dev_y, dev_risk, strict=True)],
            }
            estimators[name] = (vectorizer, estimator)
            candidates.append((risk, rejected, not lexical, -c, name))
    _, _, _, _, selected = max(candidates)
    vectorizer, estimator = estimators[selected]
    nonzero = {k: float(w) for k, w in zip(vectorizer.get_feature_names_out(), estimator.coef_[0], strict=True) if w}
    sizes = {name: len(rows) for name, rows in splits.items()}
    label_counts = {name: dict(Counter("true" if item["keep"] else "false" for r in rows for item in r["candidates"]))
                    for name, rows in splits.items()}
    state = {
        "corpus": payload["hash"], "meta": payload["meta"], "capture": payload["capture"],
        "features": sha256(args.features.read_bytes()).hexdigest(), "messages": sizes, "candidates": label_counts,
        "runtime": {"sklearn": sklearn.__version__, "numpy": np.__version__},
        "selected": selected, "threshold": trials[selected]["threshold"], "intercept": float(estimator.intercept_[0]),
        "weights": nonzero,
    }
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "model.json").write_text(json.dumps(state, ensure_ascii=False, separators=(",", ":")) + "\n")
    (args.output / "training.json").write_text(json.dumps(trials, ensure_ascii=False, indent=2) + "\n")
    joblib.dump({"estimators": estimators, "trials": trials, "selected": selected, "lineage": state},
                args.output / "checkpoint.joblib", compress=3)
    print(json.dumps({"selected": selected, "messages": sizes, "candidates": label_counts,
                      "trials": {k: {f: v for f, v in t.items() if f != "developmentScores"} for k, t in trials.items()}}, indent=2))


if __name__ == "__main__":
    main()
