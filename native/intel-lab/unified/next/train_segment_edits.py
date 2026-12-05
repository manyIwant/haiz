"""Train an edit verifier and select an operating point from separate development messages."""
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


def positive(base, revised):
    return (revised["invalidEvidence"] <= base["invalidEvidence"] and revised["tp"] >= base["tp"]
            and revised["highRisk"] <= base["highRisk"] and revised["fp"] <= base["fp"]
            and (revised["tp"] > base["tp"] or revised["fp"] < base["fp"] or revised["highRisk"] < base["highRisk"]))


def measure(rows, model, vectorizer, threshold):
    trial = Counter()
    decisions = []
    for row in rows:
        previous = row["evidence"]
        current = previous
        if row["edits"]:
            scores = model.decision_function(vectorizer.transform([edit["features"] for edit in row["edits"]]))
            scores[~np.asarray([edit["allowed"] for edit in row["edits"]], dtype=bool)] = -100.
            at = int(scores.argmax())
            if scores[at] >= threshold:
                current = row["edits"][at]["result"]
                decisions.append({"id": row["id"], "edit": at, "logit": float(scores[at]), "shared": positive(previous, current)})
        trial.update({"complete": int(current["complete"]), "strict": int(current["strict"]), "false": current["fp"],
                      "missed": current["fn"], "risk": int(bool(current["highRisk"])), "invalid": current["invalidEvidence"],
                      "lostComplete": int(previous["complete"] and not current["complete"]),
                      "lostTrue": max(0, previous["tp"] - current["tp"])})
    return {**trial, "changes": decisions}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("input", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    source = json.loads(args.input.read_bytes())
    fit = [row for row in source["rows"] if row["split"] == "fit"]
    dev = [row for row in source["rows"] if row["split"] == "dev"]
    if not fit or not dev or {r["group"] for r in fit} & {r["group"] for r in dev}:
        raise ValueError("Fit and validation scenarios overlap or are empty")
    proposals = [(edit["features"], positive(row["evidence"], edit["result"])) for row in fit for edit in row["edits"]]
    if len({label for _, label in proposals}) != 2:
        raise ValueError("Cannot train a verifier without beneficial and harmful edits")
    x, y = zip(*proposals, strict=True)
    vectorizer = DictVectorizer()
    matrix = vectorizer.fit_transform(x)
    estimators = {}
    calibration = {}
    options = []
    for regularization in (.25, 1., 4.):
        verifier = LogisticRegression(C=regularization, random_state=817, max_iter=500).fit(matrix, y)
        estimators[regularization] = verifier
        dev_scores = np.concatenate([verifier.decision_function(vectorizer.transform([e["features"] for e in row["edits"]]))
                                     for row in dev if row["edits"]])
        thresholds = sorted(set(float(t - 1e-9) for t in dev_scores.tolist()))
        safe = measure(dev, verifier, vectorizer, 50.)
        measurements = [measure(dev, verifier, vectorizer, threshold) for threshold in thresholds]
        calibration[str(regularization)] = {"baseline": safe, "thresholds": thresholds, "measurements": measurements}
        for threshold, result in zip(thresholds, measurements, strict=True):
            if result["lostComplete"] or result["lostTrue"] or result["risk"] > safe["risk"] or result["invalid"] > safe["invalid"]:
                continue
            gain = (safe["risk"] - result["risk"], safe["false"] - result["false"], safe["missed"] - result["missed"])
            if gain <= (0, 0, 0):
                continue
            options.append((*gain, result["strict"], -regularization, threshold))
    if options:
        _, _, _, _, negative_c, threshold = max(options)
        selected = -negative_c
    else:
        selected, threshold = .25, 50.
    estimator = estimators[selected]
    weights = {key: float(weight) for key, weight in zip(vectorizer.get_feature_names_out(), estimator.coef_[0], strict=True)}
    result = {key: source[key] for key in ("data", "meta", "head", "encoder")}
    for optional in ("splice", "residual"):
        if optional in source:
            result[optional] = source[optional]
    result.update(C=selected, threshold=threshold, weights=weights, intercept=float(estimator.intercept_[0]),
                  featureHash=sha256(args.input.read_bytes()).hexdigest(), sklearn=sklearn.__version__,
                  dataCounts={"fitMessages": len(fit), "devMessages": len(dev), "fitEdits": len(y),
                              "fitBeneficial": sum(y), "devEdits": sum(len(r["edits"]) for r in dev)})
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "model.json").write_text(json.dumps(result, separators=(",", ":")) + "\n")
    (args.output / "calibration.json").write_text(json.dumps(calibration, indent=2) + "\n")
    joblib.dump({"estimators": estimators, "vectorizer": vectorizer, "recipe": result, "calibration": calibration},
                args.output / "checkpoint.joblib", compress=3)
    print(json.dumps({k: v for k, v in result.items() if k != "weights"}))


if __name__ == "__main__":
    main()
