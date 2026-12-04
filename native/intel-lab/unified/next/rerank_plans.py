"""Fit a pairwise candidate ranker on old R9 training groups, calibrate on old dev."""
import argparse
from hashlib import sha256
import gzip
import json
from pathlib import Path
import unicodedata

import numpy as np
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression


def read(path):
    with gzip.open(path, "rt") as handle:
        return json.load(handle)


def normalized(text):
    return "".join(c.lower() for c in unicodedata.normalize("NFKC", text) if c.isalnum())


def features(row, plan):
    frames = plan["output"]["frames"]
    tasks = [f for f in frames if f["role"] == "task"]
    coverage = sum(f["span"]["e"] - f["span"]["s"] for f in frames) / max(1, len(row["text"]))
    result = {
        **plan["terms"], "prior": plan["rankingScore"], "coverage": coverage,
        "frames": len(frames), "tasks": len(tasks),
        "task_fields": sum(len(f["fields"]) for f in tasks),
        "task_actions": sum(f.get("action") is not None for f in tasks),
        "task_times": sum(bool(f.get("semanticTimes")) for f in tasks),
        "task_confidence": sum(f.get("confidence", 0) for f in tasks) / max(1, len(tasks)),
        "unattached": sum(f["role"] == "attachment" and f.get("parent") is None for f in frames),
    }
    for frame in frames:
        key = "role=" + frame["role"]
        result[key] = result.get(key, 0) + 1
        for field in frame["fields"]:
            key = "field=" + field["type"]
            result[key] = result.get(key, 0) + field.get("confidence", 0)
    return result


def utility(plan):
    result = plan["result"]
    return (int(result["complete"]), int(result["labelComplete"]), -result["highRisk"],
            -result["fp"] - result["fn"])


def fit(rows):
    left, right = [], []
    for row in rows:
        plans = row["candidates"]
        for i, good in enumerate(plans):
            for bad in plans[i + 1:]:
                if utility(good) == utility(bad):
                    continue
                if utility(good) < utility(bad):
                    good_plan, bad_plan = bad, good
                else:
                    good_plan, bad_plan = good, bad
                left.append(features(row, good_plan))
                right.append(features(row, bad_plan))
    vectorizer = DictVectorizer().fit(left + right)
    difference = vectorizer.transform(left) - vectorizer.transform(right)
    # Alternating orientation has the same likelihood as fitting both directions.
    labels = np.arange(len(left)) % 2
    model = LogisticRegression(C=.5, fit_intercept=False, max_iter=500, random_state=817)
    model.fit(difference.multiply((2 * labels - 1)[:, None]), labels)
    return vectorizer, model, len(left)


def rank(rows, vectorizer, model):
    for row in rows:
        candidates = row["candidates"]
        if not candidates:
            continue
        scores = model.decision_function(vectorizer.transform([features(row, p) for p in candidates]))
        i = int(scores.argmax())
        yield row, i, float(scores[i] - scores[0])


def metrics(ranked, threshold):
    predictions = []
    for row, i, gain in ranked:
        choices = row["candidates"]
        selected = i if gain > threshold else 0
        base, best = choices[0]["result"], choices[selected]["result"]
        predictions.append({
            "id": row["id"], "selected": selected, "margin": gain, "plan": choices[selected]["name"],
            "complete": best["complete"], "strict": best["labelComplete"], "base": base["complete"],
            "risk": best["highRisk"], "extra": best["fp"], "missing": best["fn"],
        })
    return {
        "messages": len(predictions), "complete": sum(r["complete"] for r in predictions),
        "strict": sum(r["strict"] for r in predictions), "extra": sum(r["extra"] for r in predictions),
        "missing": sum(r["missing"] for r in predictions), "highRiskMessages": sum(r["risk"] > 0 for r in predictions),
        "changed": sum(r["selected"] != 0 for r in predictions),
        "fixed": [r["id"] for r in predictions if r["complete"] and not r["base"]],
        "lost": [r["id"] for r in predictions if r["base"] and not r["complete"]],
    }, predictions


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("development",type=Path)
    cli.add_argument("independent",type=Path)
    cli.add_argument("regression",type=Path)
    cli.add_argument("output",type=Path)
    cli.add_argument("--preserve-recall",action="store_true",help="Require no extra missed tasks on developer calibration")
    args = cli.parse_args()
    development, independent, regression = map(read, (args.development, args.independent, args.regression))
    train = [r for r in development["rows"] if r.get("split") == "train"]
    dev = [r for r in development["rows"] if r.get("split") == "dev"]
    if not train or not dev or {r["group"] for r in train} & {r["group"] for r in dev}:
        raise ValueError("Training and calibration must contain distinct semantic groups")
    train_keys = {normalized(r["text"]) for r in train + dev}
    if train_keys & {normalized(r["text"]) for suite in (independent, regression) for r in suite["rows"]}:
        raise ValueError("Candidate development input overlaps final evaluation")
    if len({r["modelSha256"] for r in (development, independent, regression)}) != 1:
        raise ValueError("Expected the same frozen R9 model for all candidates")
    vectorizer, model, pairs = fit(train)
    calibration = list(rank(dev, vectorizer, model))
    thresholds = [0, .25, .5, 1, 2, 4, 8, None]
    def stats_at(threshold):
        return metrics(calibration, float("inf") if threshold is None else threshold)[0]
    base = stats_at(None)
    valid = [(t, m) for t in thresholds if (m := stats_at(t))["highRiskMessages"] <= base["highRiskMessages"]
             and m["extra"] <= base["extra"] and not m["lost"]
             and (not args.preserve_recall or m["missing"] <= base["missing"])]
    selected, cal = max(valid, key=lambda pair: (pair[1]["complete"], pair[1]["strict"], -pair[1]["changed"]))
    threshold = float("inf") if selected is None else selected
    report = {
        "trainingMessages": len(train), "trainingPairs": pairs, "trainingSha256": development["dataSha256"],
        "modelSha256": development["modelSha256"], "threshold": selected, "preserveRecall":args.preserve_recall,
        "weights": dict(zip(vectorizer.get_feature_names_out(), model.coef_[0], strict=True)),
        "calibration": {"baseline": base, "candidate": cal},
    }
    for name, suite in (("independent", independent), ("regression", regression)):
        ranked = list(rank(suite["rows"], vectorizer, model))
        stats, trace = metrics(ranked, threshold)
        report[name] = {"baseline": metrics(ranked, float("inf"))[0], "candidate": stats,
                        "dataSha256": suite["dataSha256"], "selections": trace}
    result = json.dumps(report, ensure_ascii=False, separators=(",", ":")) + "\n"
    args.output.write_text(result)
    print("report sha256:", sha256(result.encode()).hexdigest())
    print(json.dumps({k:{a:b for a,b in v.items() if a != "selections"} if isinstance(v, dict) else v
                      for k,v in report.items() if k != "weights"}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
