"""Apply a previously calibrated edit verifier without refitting its threshold."""
import argparse
import gzip
import json
from pathlib import Path

import joblib
import onnxruntime as ort

from sequence_crf import fingerprints
from train_dense_edits import compose, evaluate, features, grouped, load


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for field in ("encoder","saved","evaluation","output"):
        cli.add_argument(field,type=Path)
    cli.add_argument("--suite",action="append",nargs=3,required=True,metavar=("NAME","JSONL","TOKENS"))
    args = cli.parse_args()
    recipe = json.loads((args.saved/"recipe.json").read_bytes())
    evaluation = load(args.evaluation)
    if recipe["encoder"] != fingerprints(args.encoder) or evaluation["lineage"]["encoder"] != recipe["encoder"]:
        raise ValueError("Dense replay encoder lineage differs")
    session = ort.SessionOptions()
    session.intra_op_num_threads = 2
    encoder = ort.InferenceSession(str(args.encoder),session,providers=["CPUExecutionProvider"])
    suites = {}
    args.output.mkdir(exist_ok=False,parents=True)
    for name, raw, tok in args.suite:
        if name in suites:
            raise ValueError("Duplicate dense replay suite")
        evaluations = evaluation["suites"][name]
        suites[name] = (evaluations,features(encoder,Path(raw),Path(tok),evaluations))
    reports = {}
    actual = {}
    for name in ("numeric","contextual"):
        state = joblib.load(args.saved/(name+".joblib"))
        stored = state["selected"]
        if stored != recipe["models"][name]["selected"]:
            raise ValueError("Calibration parameters differ from saved recipe")
        model = state["model"]
        reports[name] = {}
        actual[name] = {}
        for suite,(examples, evidence) in suites.items():
            matrix = compose(examples,evidence,model)
            logits = grouped(examples,model["classifier"].decision_function(matrix) if len(matrix) else [])
            scores, output = evaluate(examples,logits,stored["threshold"] if stored else None,True)
            reports[name][suite] = scores
            actual[name][suite] = output
    record = {"model":{name:fingerprints(args.saved/(name+".joblib")) for name in reports},
              "options":fingerprints(args.evaluation),"suites":{name:fingerprints(Path(raw)) for name,raw,_ in args.suite},
              "reports":reports}
    with gzip.open(args.output/"actual.json.gz","wt",encoding="utf-8") as file:
        json.dump(actual,file,ensure_ascii=False)
    (args.output/"report.json").write_text(json.dumps(record,indent=2)+"\n")
    print(json.dumps(reports),flush=True)


if __name__ == "__main__":
    main()
