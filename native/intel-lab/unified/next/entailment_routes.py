"""Calibrate cloud-only NLI on historical candidate edits, then replay a frozen suite."""
import argparse
import gzip
import json
from pathlib import Path

from entailment_probe import Entailment, REVISION, fingerprint


def read(path):
    with gzip.open(path, "rt", encoding="utf-8") as file:
        return json.load(file)


def attach_scores(model, rows):
    prompts = [prompt for row in rows for example in row["examples"] for prompt in [
        {"premise": row["premise"], "hypothesis": "这条通知要求收件人执行这件事：" + example["claim"] + "。"},
        {"premise": row["premise"], "hypothesis": "这条通知明确说明当前不用执行这件事：" + example["claim"] + "。"}]]
    raw = iter(model.infer(prompts))
    for row in rows:
        for example in row["examples"]:
            positive, negative = next(raw), next(raw)
            example["positive"] = positive["margin"]
            example["negative"] = negative["margin"]
            example["contrast"] = positive["margin"] - negative["margin"]
            example["logits"] = [positive["logits"], negative["logits"]]


def decide(row, feature, threshold):
    if feature and row["sender"] == "official":
        chosen = min(row["examples"], key=lambda c: c[feature], default=None)
        if chosen and chosen[feature] <= threshold:
            return chosen
    return None


def evaluate(rows, feature=None, threshold=None):
    totals = dict(complete=0, strict=0, tp=0, fp=0, highRisk=0, invalid=0, changed=0, lostTrue=0,
                  lostComplete=0, addedRisk=0, review=0)
    for row in rows:
        old = row["baseline"]
        option = decide(row, feature, threshold)
        after = option["after"] if option else old
        for key in ("complete", "strict", "tp", "fp", "invalid"):
            totals[key] += after[key]
        totals["highRisk"] += bool(after["highRisk"])
        totals["changed"] += option is not None
        totals["lostTrue"] += max(0, old["tp"] - after["tp"])
        totals["addedRisk"] += max(0, after["highRisk"] - old["highRisk"])
        totals["lostComplete"] += old["complete"] and not after["complete"]
        totals["review"] += row["review"] or option is not None
    return totals


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for field in ("model", "history", "evaluation", "output", "report"):
        cli.add_argument(field, type=Path)
    args = cli.parse_args()
    model = Entailment(args.model)
    prior = read(args.history)
    held = read(args.evaluation)
    rows = prior["suites"]["dev"]
    attach_scores(model, rows)
    fit = [row for row in rows if row["split"] == "fit"]
    dev = [row for row in rows if row["split"] == "dev"]
    if not fit or not dev:
        raise ValueError("Expected both historical calibration groups")
    baseline = {"fit": evaluate(fit), "dev": evaluate(dev)}
    grid = []
    for feature in ("positive", "contrast"):
        options = sorted({example[feature] for row in fit if row["sender"] == "official" for example in row["examples"]})
        for threshold in options:
            grid.append({"feature": feature, "threshold": threshold, "fit": evaluate(fit, feature, threshold),
                         "dev": evaluate(dev, feature, threshold)})
    accepted = [option for option in grid if all(
        not option[key]["lostTrue"] and not option[key]["lostComplete"] and not option[key]["addedRisk"] and
        option[key]["invalid"] <= baseline[key]["invalid"] and option[key]["fp"] <= baseline[key]["fp"] and
        (option[key]["fp"] < baseline[key]["fp"] or option[key]["highRisk"] < baseline[key]["highRisk"])
        for key in ("fit", "dev"))]
    chosen = min(accepted, key=lambda option: (option["dev"]["highRisk"], option["dev"]["fp"], option["dev"]["review"],
                 option["fit"]["highRisk"], option["fit"]["fp"]), default=None)
    feature, threshold = (chosen["feature"], chosen["threshold"]) if chosen else (None, None)
    outputs = {}
    for name, suite in held["suites"].items():
        attach_scores(model, suite)
        outputs[name] = {"original": evaluate(suite), "adjusted": evaluate(suite, feature, threshold)}
        for row in suite:
            choice = decide(row, feature, threshold)
            row["selected"] = choice["index"] if choice else None
    result = {"revision": REVISION, "assets": model.assets, "history": fingerprint(args.history),
              "evaluation": fingerprint(args.evaluation), "partitions": {name: {
                  "messages": len(partition), "officialOptions": sum(len(row["examples"]) for row in partition
                       if row["sender"] == "official")} for name, partition in (("fit",fit),("dev",dev))},
              "historic": baseline, "grid": grid, "selected": chosen, "suites": outputs}
    args.report.write_text(json.dumps(result, indent=2) + "\n")
    with gzip.open(args.output, "wt", encoding="utf-8") as file:
        json.dump({"result": result, "history": rows, "evaluation": held["suites"]}, file, ensure_ascii=False)
    print(json.dumps({key: result[key] for key in ("partitions","selected","suites")}), flush=True)


if __name__ == "__main__":
    main()
