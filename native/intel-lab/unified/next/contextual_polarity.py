"""Fit a CRF over frozen contextual character features from the actual R9 ONNX graph."""
import argparse
from collections import Counter
import gzip
from importlib.metadata import version
import json
from pathlib import Path
import time

import joblib
import numpy as np
import onnx
import onnxruntime as ort
import pycrfsuite
from sklearn.decomposition import PCA

from sequence_crf import canon, fingerprints, gold_tags, read, spans, utf16_offsets
from train_polarity_lane import POLARITY

HIDDEN = "/enc/encoder/layer.2/output/LayerNorm/LayerNormalization_output_0"
R9_SHA = "c9929fe9f6383cb691fe1d7825d97ffa8a91b3c698014ee135c9585961815483"
VOCAB_SHA = "45bbac6b341c319adc98a532532882e91a9cefc0329aa57bac9ae761c27b291c"
WIDTH = 768


def sessions(source, output):
    if fingerprints(source) != R9_SHA:
        raise ValueError("Expected frozen R9 APK weight")
    model = onnx.load(source)
    previous = [v.name for v in model.graph.output]
    if not any(HIDDEN in node.output for node in model.graph.node):
        raise ValueError("Expected final R9 layer-normalization tensor")
    model.graph.output.append(onnx.helper.make_tensor_value_info(HIDDEN, onnx.TensorProto.FLOAT, ["batch", "tokens", WIDTH]))
    onnx.checker.check_model(model)
    onnx.save(model, output)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(output), options, providers=["CPUExecutionProvider"])
    reference = ort.InferenceSession(str(source), options, providers=["CPUExecutionProvider"])
    return session, reference, previous


def bundle(jsonl, tokens):
    rows = read(jsonl)
    source = json.loads(tokens.read_text())
    if source["data"] != fingerprints(jsonl) or source["vocab"] != VOCAB_SHA:
        raise ValueError("Token bundle lineage differs")
    for row, pieces in zip(rows, source["windows"], strict=True):
        if row["id"] != pieces["id"] or row["text"] != pieces["text"]:
            raise ValueError("Token bundle rows differ")
    return rows, source["windows"]


def inputs(batch):
    width = max(len(window["ids"]) for window in batch)
    shape = (len(batch), width)
    ids = np.zeros(shape, dtype=np.int64)
    mask = np.zeros(shape, dtype=np.int64)
    for i, window in enumerate(batch):
        n = len(window["ids"])
        ids[i, :n] = window["ids"]
        mask[i, :n] = 1
    return {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros(shape, dtype=np.int64)}


def encode(session, entries):
    values = [np.zeros((len(row["pieces"]), WIDTH), dtype=np.float32) for row in entries]
    edges = [np.full(len(row["pieces"]), -1) for row in entries]
    items = sorted(((i, w) for i, row in enumerate(entries) for w in row["windows"]), key=lambda x: len(x[1]["ids"]))
    for at in range(0, len(items), 12):
        batch = items[at:at + 12]
        prediction = session.run([HIDDEN], inputs([w for _, w in batch]))[0]
        for (index, window), hidden in zip(batch, prediction, strict=True):
            size = window["to"] - window["from"]
            for local in range(size):
                index_piece = window["from"] + local
                center_distance = min(local, size - local - 1)
                if center_distance > edges[index][index_piece]:
                    edges[index][index_piece] = center_distance
                    values[index][index_piece] = hidden[local + 1]
    result = []
    uncovered = 0
    for row, hidden in zip(entries, values, strict=True):
        offsets = utf16_offsets(row["text"])
        indices = {offset: index for index, offset in enumerate(offsets)}
        chars = np.zeros((len(row["text"]), WIDTH), dtype=np.float32)
        seen = np.zeros(len(chars), dtype=bool)
        for piece, vector in zip(row["pieces"], hidden, strict=True):
            start, end = indices[piece["s"]], indices[piece["e"]]
            chars[start:end] = vector
            seen[start:end] = True
        uncovered += sum(not hit and not char.isspace() for char, hit in zip(row["text"], seen, strict=True))
        result.append(chars)
    return result, int(uncovered)


def features(projection, matrix):
    return [{f"input-{i}": float(value) for i, value in enumerate(row)} for row in projection.transform(matrix)]


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("model", type=Path)
    cli.add_argument("corpus", type=Path)
    cli.add_argument("tokens", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--suite", nargs=3, action="append", required=True, metavar=("NAME", "JSONL", "TOKEN_BUNDLE"))
    args = cli.parse_args()
    if len({name for name, _, _ in args.suite}) != len(args.suite):
        raise ValueError("Repeated suite")
    corpus, pieces = bundle(args.corpus, args.tokens)
    train = [(r, t) for r, t in zip(corpus, pieces, strict=True) if r["split"] == "train"]
    train_text = {canon(r["text"]) for r, _ in train}
    suites = {name: bundle(Path(raw), Path(encoded)) for name, raw, encoded in args.suite}
    if any(canon(row["text"]) in train_text for rows, _ in suites.values() for row in rows):
        raise ValueError("Evaluation intersects training")
    args.output.mkdir(parents=True, exist_ok=False)
    graph = args.output / "encoder-output.onnx"
    session, reference, existing = sessions(args.model, graph)
    probes = inputs([t["windows"][0] for _, t in train[:6]])
    diffs = {name: float(np.max(np.abs(a - b))) for name, a, b in
             zip(existing, reference.run(existing, probes), session.run(existing, probes), strict=True)}
    if max(diffs.values()) > 1e-5:
        raise ValueError(f"Existing model outputs changed: {diffs}")
    del reference
    start = time.monotonic()
    encoded, uncovered = encode(session, [t for _, t in train])
    print("train encoded", len(encoded), round(time.monotonic() - start, 2), "seconds", flush=True)
    projection = PCA(n_components=48, whiten=True, svd_solver="randomized", random_state=817).fit(np.vstack(encoded))
    joblib.dump(projection, args.output / "projection.joblib", compress=3)
    weights = args.output / "contextual.crfsuite"
    count = Counter()
    params = {"c1": 0., "c2": .6, "max_iterations": 100, "feature.possible_transitions": True, "feature.possible_states": True}
    trainer = pycrfsuite.Trainer(algorithm="lbfgs", verbose=False)
    trainer.set_params(params)
    for (row, _), matrix in zip(train, encoded, strict=True):
        role, _, _ = gold_tags(row)
        labels = [tag if tag.partition(":")[2] in POLARITY else "O" for tag in role]
        count.update(label[2:] for label in labels if label.startswith("B:"))
        trainer.append(features(projection, matrix), labels)
    trainer.train(str(weights))
    tagger = pycrfsuite.Tagger()
    tagger.open(str(weights))
    hashes = {name: fingerprints(Path(raw)) for name, raw, _ in args.suite}
    guide = {name: fingerprints(Path(encoded)) for name, _, encoded in args.suite}
    model = fingerprints(weights)
    deployment = {
        "components": projection.components_.astype(np.float32).tolist(),
        "mean": projection.mean_.astype(np.float32).tolist(),
        "deviation": np.sqrt(projection.explained_variance_).astype(np.float32).tolist(),
        "labels": tagger.labels(),
        "stateFeatures": [[feature, label, weight] for (feature, label), weight in tagger.info().state_features.items()],
        "transitions": [[left, right, weight] for (left, right), weight in tagger.info().transitions.items()],
    }
    (args.output / "deployment.json").write_text(json.dumps(deployment, separators=(",", ":")) + "\n")
    recipe = {"r9": R9_SHA, "vocab": VOCAB_SHA, "data": fingerprints(args.corpus), "trainTokens": fingerprints(args.tokens),
              "train": len(train), "trainUncoveredCharacters": uncovered, "labelCounts": count, "graph": fingerprints(graph),
              "parityMaxAbs": diffs, "dimension": projection.n_components_, "model": model, "parameters": params,
              "runtime": {name: version(name) for name in ("onnx", "onnxruntime", "python-crfsuite", "scikit-learn")},
              "iterations": trainer.logparser.iterations, "suiteHashes": hashes, "tokenHashes": guide}
    (args.output / "recipe.json").write_text(json.dumps(recipe, ensure_ascii=False, indent=2) + "\n")
    result = {"data": recipe["data"], "model": model, "eval": {}}
    for name, (rows, entries) in suites.items():
        measured, _ = encode(session, entries)
        predictions = []
        for row, matrix in zip(rows, measured, strict=True):
            labels = tagger.tag(features(projection, matrix))
            text = row["text"]
            predictions.append({"id": row["id"], "text": text, "scopes": spans(text, utf16_offsets(text), labels, tagger, labels)})
        result["eval"][name] = {"hash": hashes[name], "predictions": predictions}
        print(name, len(rows), "actual outputs", flush=True)
    with gzip.open(args.output / "predictions.gz", "wt", encoding="utf-8") as out:
        json.dump(result, out, ensure_ascii=False, separators=(",", ":"))
        out.write("\n")
    print(weights.stat().st_size, "model bytes", json.dumps(diffs), flush=True)


if __name__ == "__main__":
    main()
