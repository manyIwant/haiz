"""Train character-level linear-chain CRFs for joint structure and evidence."""
import argparse
from collections import Counter
import gzip
from hashlib import sha256
from importlib.metadata import version
import json
from pathlib import Path
import re
import unicodedata

import pycrfsuite

OUTSIDE = "O"
FIELD_TYPES = {"action", "object", "condition", "time", "negative", "exemption", "audience", "requirement", "target"}
PREFIX = re.compile(r"如果|要是|假如|只要|只有|务必|麻烦|请|不要|先别|无需|不用|听说|还没核实|能否|已经")
BOUNDARY = re.compile(r"[，,；;。！？?!\s]")
CUES = re.compile(r"如果|要是|假如|只要|只有|的话|才可以|才能|就|之前|之后|不用|无需|先别|不要|听说|已经")


def fingerprints(path):
    return sha256(path.read_bytes()).hexdigest()


def read(path):
    return [json.loads(line) for line in path.read_text().splitlines()]


def canon(s):
    return "".join(c.lower() for c in unicodedata.normalize("NFKC", s) if c.isalnum())


def utf16_offsets(raw):
    offsets = [0]
    for char in raw:
        offsets.append(offsets[-1] + (2 if ord(char) > 65535 else 1))
    return offsets


def gold_tags(row):
    raw = row["text"]
    indexes = {offset: index for index, offset in enumerate(utf16_offsets(raw))}
    roles = [OUTSIDE] * len(raw)
    fields = [OUTSIDE] * len(raw)
    overlaps = 0

    def add(tags, item, label):
        first, after = indexes[item["s"]], indexes[item["e"]]
        if first >= after:
            raise ValueError(f"Empty annotation in {row['id']}")
        if any(value != OUTSIDE for value in tags[first:after]):
            return False
        tags[first:after] = [f"B:{label}"] + [f"I:{label}"] * (after - first - 1)
        return True

    for frame in row["frames"]:
        if not add(roles, frame, frame["role"]):
            raise ValueError(f"Overlapping frame annotation in {row['id']}")
        for field in frame["fields"]:
            if field["type"] in FIELD_TYPES and not add(fields, field, field["type"]):
                overlaps += 1
    return roles, fields, overlaps


def build_lexicon(rows):
    actions = Counter()
    for row in rows:
        raw = row["text"]
        indices = {offset: i for i, offset in enumerate(utf16_offsets(raw))}
        seen = {raw[indices[field["s"]]: indices[field["e"]]]
                for frame in row["frames"] if frame["role"] == "task"
                for field in frame["fields"] if field["type"] == "action"}
        actions.update(seen)
    return {text for text, count in actions.items() if count >= 2 and 1 <= len(text) <= 5 and not BOUNDARY.search(text)}


def character_features(row, lexicon, use_source):
    raw = row["text"]
    source = row.get("sender", "unknown")
    leading = PREFIX.match(raw)
    marked = {i: cue.group() for cue in CUES.finditer(raw) for i in range(cue.start(), cue.end())}
    starts = {}
    inside = {}
    for i in range(len(raw)):
        for length in range(1, 6):
            if (word := raw[i:i + length]) in lexicon and len(word) == length:
                starts[i] = length
                for j in range(i, i + length):
                    inside[j] = max(inside.get(j, 0), length)
    for i, char in enumerate(raw):
        data = ["bias", f"shape={unicodedata.category(char)}", f"ch={char}"]
        if use_source:
            data.insert(1, f"source={source}")
        for delta in [-3, -2, -1, 1, 2, 3]:
            point = i + delta
            value = raw[point] if 0 <= point < len(raw) else "BOS" if point < 0 else "EOS"
            data.append(f"ch{delta:+}={value}")
        for delta in [-2, -1, 0, 1]:
            point = i + delta
            if 0 <= point < len(raw) - 1:
                data.append(f"pair{delta:+}={raw[point:point + 2]}")
        if leading:
            data.append("message-start=" + leading.group())
        if i in marked:
            data.append("cue=" + marked[i])
        if i in starts:
            data.append(f"action-lex-start={starts[i]}")
        if i in inside:
            data.append(f"action-lex-inside={inside[i]}")
        if i == 0 or BOUNDARY.fullmatch(raw[i - 1]):
            data.append("after-break")
        if i == len(raw) - 1 or BOUNDARY.fullmatch(raw[i + 1]):
            data.append("before-break")
        yield data


def spans(raw, offsets, tags, tagger, source_tags):
    start = 0
    result = []

    def append(end, label):
        if label != OUTSIDE:
            pos = {"s": offsets[start], "e": offsets[end], "text": raw[start:end]}
            result.append({**pos, "type": label,
                           "confidence": min(tagger.marginal(source_tags[i], i) for i in range(start, end))})

    previous = OUTSIDE
    for i, tag in enumerate(tags):
        prefix, _, label = tag.partition(":")
        label = label or OUTSIDE
        if previous != label or prefix == "B":
            append(i, previous)
            start = i
        previous = label
    append(len(tags), previous)
    return result


def predict(row, lexicon, taggers, use_source):
    text = row["text"]
    offsets = utf16_offsets(text)
    features = list(character_features(row, lexicon, use_source))
    output = {}
    joint = taggers["joint"].tag(features)
    labels = [label.split("+", 1) for label in joint]
    pairs = {}
    for i, lane in enumerate(("role", "field")):
        independent = taggers[lane].tag(features)
        pairs[lane] = [spans(text, offsets, [label[i] for label in labels], taggers["joint"], joint),
                       spans(text, offsets, independent, taggers[lane], independent)]
    for i, model in enumerate(("joint", "factorized")):
        roles, fields = pairs["role"][i], pairs["field"][i]
        frames = [{"span": {k: span[k] for k in ("s", "e", "text")}, "role": span["type"], "confidence": span["confidence"],
                   "parent": None, "fields": [f for f in fields if span["s"] <= f["s"] < f["e"] <= span["e"]]}
                  for span in roles]
        output[model] = {"frames": frames, "starts": [f["span"]["s"] for f in frames[1:]], "rawFields": fields}
    return {"id": row["id"], "text": text, "outputs": output}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("corpus", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--suite", nargs=2, action="append", required=True, metavar=("NAME", "JSONL"))
    cli.add_argument("--omit-source", action="store_true")
    args = cli.parse_args()
    use_source = not args.omit_source
    corpus = read(args.corpus)
    train = [row for row in corpus if row["split"] == "train"]
    calibration = [row for row in corpus if row["split"] == "dev"]
    train_texts = {canon(row["text"]) for row in train}
    files = {name: Path(file) for name, file in args.suite}
    if len(files) != len(args.suite) or "dev" in files:
        raise ValueError("Suite names must be unique and cannot be dev")
    suites = {"dev": calibration, **{name: read(file) for name, file in files.items()}}
    if any(canon(row["text"]) in train_texts for rows in suites.values() for row in rows):
        raise ValueError("Normalized overlap between training and evaluation")
    args.output.mkdir(parents=True, exist_ok=False)
    lexicon = build_lexicon(train)
    features = [list(character_features(row, lexicon, use_source)) for row in train]
    annotations = [gold_tags(row) for row in train]
    taggers = {}
    recipe = {"c1": .10, "c2": .18, "max_iterations": 80, "feature.possible_transitions": True}
    model_meta = {}
    for name in ("joint", "role", "field"):
        trainer = pycrfsuite.Trainer(algorithm="lbfgs", verbose=False)
        trainer.set_params(recipe)
        for x, (role, field, _) in zip(features, annotations, strict=True):
            tags = [f"{r}+{f}" for r, f in zip(role, field, strict=True)] if name == "joint" else role if name == "role" else field
            trainer.append(x, tags)
        checkpoint = args.output / f"{name}.crfsuite"
        trainer.train(str(checkpoint))
        tagger = pycrfsuite.Tagger()
        tagger.open(str(checkpoint))
        taggers[name] = tagger
        model_meta[name] = {"bytes": checkpoint.stat().st_size, "sha256": fingerprints(checkpoint),
                            "labels": tagger.labels(), "iterations": trainer.logparser.iterations}
        print(name, model_meta[name]["bytes"], len(tagger.labels()), "labels", flush=True)
    metadata = {"corpus": fingerprints(args.corpus), "train": len(train), "featureLexicon": sorted(lexicon),
                "overlappingFieldAnnotations": sum(item[2] for item in annotations),
                "suiteHashes": {name: fingerprints(path) for name, path in files.items()},
                "recipe": recipe, "usesSource": use_source, "version": version("python-crfsuite"), "models": model_meta}
    (args.output / "recipe.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n")
    result = {}
    for name, rows in suites.items():
        result[name] = [predict(row, lexicon, taggers, use_source) for row in rows]
        print(name, len(rows), "actual outputs", flush=True)
    with gzip.open(args.output / "predictions.gz", "wt", encoding="utf-8") as output:
        json.dump({"corpus": metadata["corpus"], "suiteHashes": metadata["suiteHashes"], "usesSource": use_source, "outputs": result},
                  output, ensure_ascii=False, separators=(",", ":"))
        output.write("\n")


if __name__ == "__main__":
    main()
