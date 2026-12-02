"""Audit the r6 dataset and the exported r5 data without exposing private sources."""
import argparse
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from hashlib import sha256
import json
from pathlib import Path
import re
import unicodedata


def read(path):
    return [json.loads(line) for line in path.read_text().splitlines() if line]


def norm(text):
    return "".join(c for c in unicodedata.normalize("NFKC", text).lower() if c.isalnum())


def character(c):
    if c.isspace():
        return " " if c != "\n" else c
    q = unicodedata.normalize("NFKC", c).lower()
    return ("0" if q in "0123456789" else q) if len(q) == 1 else c


def grams(text, n):
    return {text[i:i+n] for i in range(len(text)-n+1)}


def length_summary(values):
    values = sorted(values)
    return {k: values[min(len(values)-1, int(len(values)*q))] for k, q in (("min", 0), ("p50", .5), ("p95", .95), ("max", 1))}


def signature(row):
    """Compare normalized starts and roles across exact normalized texts."""
    utf16 = row["text"].encode("utf-16-le")
    return tuple((len(norm(utf16[:2*u["s"]].decode("utf-16-le"))), u["role"], u.get("kind")) for u in row["units"])


def catalog(rows, vocab):
    lengths = [len(r["text"]) for r in rows]
    chars = [character(c) for r in rows for c in r["text"]]
    signatures = defaultdict(set)
    for row in rows:
        signatures[norm(row["text"])].add(signature(row))
    return {"rows": len(rows), "groupIds": len({r["group"] for r in rows}), "normalizedUnique": len(signatures),
            "duplicateRows": len(rows)-len(signatures),
            "conflictingNormalizedAnnotations": sum(len(v)>1 for v in signatures.values()),
            "sources": Counter(r["source"] for r in rows), "styles": Counter(r["style"] for r in rows),
            "roles": Counter(u["role"] for r in rows for u in r["units"]),
            "kinds": Counter(u["kind"] for r in rows for u in r["units"] if "kind" in u),
            "difficulties": Counter(r.get("difficulty", "legacy/unlabelled") for r in rows),
            "lengthCodePoints": length_summary(lengths), "oovCharacters": sum(c not in vocab for c in chars), "characters": len(chars)}


def indexed(rows):
    keys = {norm(r["text"]): r["id"] for r in rows if r["text"]}
    index = defaultdict(set)
    for key in keys:
        for g in grams(key, 3):
            index[g].add(key)
    return keys, index


def compare(train, test):
    keys, index = indexed(train)
    seen = set().union(*(grams(t, 6) for t in keys))
    exact, phrase, near = [], [], []
    examples = {}
    for r in test:
        t = norm(r["text"])
        if t in keys:
            exact.append(r["id"])
        if grams(t, 6) & seen:
            phrase.append(r["id"])
        candidates = Counter()
        for g in grams(t, 3):
            candidates.update(index.get(g, ()))
        for other, _ in candidates.most_common(30):
            if min(len(t),len(other)) < 8:
                continue
            if SequenceMatcher(None, t, other, autojunk=False).ratio() >= 0.85:
                near.append(r["id"])
                if len(examples) < 8:
                    examples[r["id"]] = keys[other]
                break
    return {"testRows": len(test), "exact": len(exact), "sixCharacterOverlap": len(phrase),
            "nearAtLeast085": len(near), "exactIds": exact, "nearExamples": examples}


def old_data(folder):
    out = {}
    old_train = []
    for name in ("boundary", "clauses", "unlabeled"):
        path = folder / (name+".jsonl")
        rows = read(path)
        splits = {}
        for split in sorted({r["split"] for r in rows}):
            subset = [r for r in rows if r["split"] == split]
            counts = Counter(norm(r["text"]) for r in subset)
            splits[split] = {"rows": len(subset), "sources": Counter(r["source"] for r in subset),
                             "normalizedRepeats": sum(n-1 for n in counts.values()), "lengthCodePoints": length_summary([len(r["text"]) for r in subset]),
                             "roles": Counter(r["role"] for r in subset if "role" in r),
                             "kinds": Counter(r["kind"] for r in subset if r.get("kind"))}
        out[name] = {"sha256": sha256(path.read_bytes()).hexdigest(), "splits": splits}
        if name == "boundary":
            train = [r for r in rows if r["split"]=="train"]
            for split in ("val-b", "val-bhand"):
                out[name][split + "VsTrain"] = compare(train, [r for r in rows if r["split"]==split])
            old_train += train
        else:
            old_train += [{**r, "id": r["mid"]} for r in rows if r["split"] in ("train", "unlab")]
    return out, old_train


def main():
    p = argparse.ArgumentParser()
    p.add_argument("records", type=Path)
    p.add_argument("manifest", type=Path)
    p.add_argument("old_export", type=Path)
    p.add_argument("output", type=Path)
    args = p.parse_args()
    rows = read(args.records)
    vocab = json.loads(args.manifest.read_text())["vocabulary"]
    data = {split: [r for r in rows if r["split"] == split] for split in ("train", "dev", "validation", "holdout")}
    old, old_train = old_data(args.old_export)
    result = {
        "dataSha256": sha256(args.records.read_bytes()).hexdigest(),
        "vocabularySizeIncludingPadAndUnk": len(vocab)+2,
        "r6": {s: catalog(v, vocab) for s, v in data.items()},
        "r6CrossSplit": {s: compare(data["train"], v) for s, v in data.items() if s != "train"},
        "r5": old,
        "historicalR5VsR6Holdout": compare(old_train, data["holdout"]),
        "notes": "Near match uses SequenceMatcher >= 0.85 among the 30 closest shared-trigram candidates; semantic paraphrases may escape this audit.",
    }
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2)+"\n")


if __name__ == "__main__":
    main()
