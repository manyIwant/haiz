"""Fit a source-blind CRF to non-executable clause scopes."""
import argparse
from collections import Counter
import gzip
from importlib.metadata import version
import json
from pathlib import Path

import pycrfsuite

from sequence_crf import build_lexicon, canon, character_features, fingerprints, gold_tags, read, spans, utf16_offsets

POLARITY = {"negation", "defer", "conditional_exemption", "completed_exemption"}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("corpus", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--suite", nargs=2, action="append", required=True, metavar=("NAME", "JSONL"))
    args = cli.parse_args()
    files = {name: Path(path) for name, path in args.suite}
    if len(files) != len(args.suite):
        raise ValueError("Repeated suite")
    rows = [row for row in read(args.corpus) if row["split"] == "train"]
    lexicon = build_lexicon(rows)
    train_text = {canon(r["text"]) for r in rows}
    suites = {name: read(path) for name, path in files.items()}
    if any(canon(row["text"]) in train_text for batch in suites.values() for row in batch):
        raise ValueError("Evaluation intersects training")
    args.output.mkdir(parents=True, exist_ok=False)
    model = args.output / "polarity.crfsuite"
    params = {"c1": .1, "c2": .18, "max_iterations": 100, "feature.possible_transitions": True}
    trainer = pycrfsuite.Trainer(algorithm="lbfgs", verbose=False)
    trainer.set_params(params)
    counts = Counter()
    for row in rows:
        roles, _, _ = gold_tags(row)
        labels = [tag if tag.partition(":")[2] in POLARITY else "O" for tag in roles]
        counts.update(label[2:] for label in labels if label.startswith("B:"))
        trainer.append(list(character_features(row, lexicon, False)), labels)
    trainer.train(str(model))
    tagger = pycrfsuite.Tagger()
    tagger.open(str(model))
    recipe = {"data": fingerprints(args.corpus), "train": len(rows), "labels": counts, "parameters": params,
              "features": sorted(lexicon), "version": version("python-crfsuite"), "model": fingerprints(model),
              "bytes": model.stat().st_size, "iterations": trainer.logparser.iterations}
    (args.output / "recipe.json").write_text(json.dumps(recipe, ensure_ascii=False, indent=2) + "\n")
    outputs = {}
    for name, batch in suites.items():
        candidates = []
        for row in batch:
            text = row["text"]
            labels = tagger.tag(list(character_features(row, lexicon, False)))
            scopes = spans(text, utf16_offsets(text), labels, tagger, labels)
            candidates.append({"id": row["id"], "text": text, "scopes": scopes})
        outputs[name] = {"hash": fingerprints(files[name]), "predictions": candidates}
    result = {"data": recipe["data"], "model": recipe["model"], "eval": outputs}
    with gzip.open(args.output / "predictions.gz", "wt", encoding="utf-8") as writer:
        json.dump(result, writer, ensure_ascii=False, separators=(",", ":"))
        writer.write("\n")
    print(len(rows), counts, recipe["bytes"], "bytes", result["model"])


if __name__ == "__main__":
    main()
