"""Score task disposition on the same inputs with no task or relation credit."""
import argparse
import gzip
from hashlib import sha256
import json
from pathlib import Path
from statistics import median

HERE = Path(__file__).resolve().parent


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("frozen", type=Path)
    cli.add_argument("teacher", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    with gzip.open(args.frozen, "rt") as handle:
        report = json.load(handle)
    inference = json.loads(args.teacher.read_text())
    spec = json.loads((HERE.parent / "product/weights.json").read_text())[inference["variant"]]
    if (inference["dataSha256"] != report["hash"] or inference.get("triageSha256") !=
            sha256((HERE / "triage.py").read_bytes()).hexdigest() or
            inference["files"] != {spec["file"]: spec["sha256"]} or
            inference["weightBytes"] != spec["bytes"]):
        raise ValueError("Teacher disposition run lineage mismatch")
    models = ["Claude", "R9-full", "Unified", "with-Directive"]
    predictions = inference["predictions"]
    coverage = set(inference["ids"])
    if coverage != set(predictions) or len(coverage) != len(inference["ids"]):
        raise ValueError("Disposition response coverage mismatch")
    checked = []
    for example in report["examples"]:
        source = predictions.get(example["id"])
        if source is None:
            continue
        row = example["row"]
        truth = any(f["role"] == "task" for f in row["frames"])
        options = {name: any(f["role"] == "task" for f in example["outputs"][name]["frames"]) for name in models}
        options["teacher"] = source["parsed"]["todo"] if source["parsed"] else None
        checked.append({"id":example["id"],"category":row["category"],"text":row["text"],"expected":truth,
                        "predicted":options,"teacherRaw":source["raw"],"teacherError":source["error"],"ms":source["ms"]})
    if len(checked) != len(coverage):
        raise ValueError("Missing frozen disposition input")
    metrics = {}
    for name in models + ["teacher"]:
        correct = sum(r["predicted"][name] == r["expected"] for r in checked)
        fp = sum(r["predicted"][name] is True and r["expected"] is False for r in checked)
        fn = sum(r["predicted"][name] is False and r["expected"] is True for r in checked)
        invalid = sum(r["predicted"][name] is None for r in checked)
        metrics[name] = {"correct":correct,"falseNewTask":fp,"missedTask":fn,"invalid":invalid}
    result = {"dataSha256":report["hash"],"sourceSha256":sha256(args.teacher.read_bytes()).hexdigest(),
              "weightBytes":inference["weightBytes"],"peakRssKiB":inference["peakRssKiB"],
              "p50Ms":median(r["ms"] for r in checked), "messages":len(checked),"metrics":metrics,"rows":checked}
    args.output.write_text(json.dumps(result,ensure_ascii=False,separators=(",", ":")) + "\n")
    print(json.dumps({k:v for k,v in result.items() if k!="rows"}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
