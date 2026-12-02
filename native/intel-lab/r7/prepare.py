"""Normalize R6 messages, resolve contradictory boundaries, and group near variants."""
import argparse
from collections import Counter, defaultdict
from difflib import SequenceMatcher
import hashlib
import json
from pathlib import Path
import unicodedata


def norm(text):
    return "".join(c for c in unicodedata.normalize("NFKC", text).lower() if c.isalnum())


def read(path):
    return [json.loads(line) for line in path.read_text().splitlines() if line]


def canonical(row):
    raw = row["text"].encode("utf-16-le")
    return tuple((len(norm(raw[:2*u["s"]].decode("utf-16-le"))), u["role"], u.get("kind")) for u in row["units"])


def grams(text):
    return {text[i:i+3] for i in range(len(text)-2)}


def clusters(rows):
    """Lexical near-neighbor proxy; group on normalized text and high edit similarity."""
    members = {}
    index = defaultdict(list)
    for row in rows:
        text = norm(row["text"])
        if text in members:
            continue
        candidates = Counter(other for g in grams(text) for other in index[g])
        group = text
        for other, _ in candidates.most_common(20):
            if min(len(text), len(other)) >= 9 and SequenceMatcher(None, text, other, autojunk=False).ratio() >= .90:
                group = members[other]
                break
        members[text] = group
        for g in grams(text):
            index[g].append(text)
    return members, index


def main():
    parser = argparse.ArgumentParser()
    for name in ("legacy", "authored", "output", "audit"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    legacy = [r for r in read(args.legacy) if r["split"] == "train"]
    authored = read(args.authored)
    signatures = defaultdict(set)
    for row in legacy:
        signatures[norm(row["text"])].add(canonical(row))
    conflicts = {key for key, sig in signatures.items() if len(sig) > 1}
    group, index = clusters(legacy)
    seen = set()
    kept = []
    for row in legacy:
        text = norm(row["text"])
        if text in conflicts:
            continue
        key = (group[text], row["style"])
        if key in seen:
            continue
        seen.add(key)
        kept.append(row["id"])
    # Also audit the original, not just the curated subset, against every new split.
    six = {s[i:i+6] for s in group for i in range(len(s)-5)}
    overlaps = {}
    for split in ("train", "dev", "holdout"):
        exact, near, short = set(), set(), set()
        for row in authored:
            if row["split"] != split:
                continue
            text = norm(row["text"])
            if text in group:
                exact.add(row["group"])
            if any(text[i:i+6] in six for i in range(len(text)-5)):
                short.add(row["group"])
            candidates = Counter(other for g in grams(text) for other in index[g])
            if any(min(len(text), len(s)) >= 9 and SequenceMatcher(None, text, s, autojunk=False).ratio() >= .85 for s, _ in candidates.most_common(30)):
                near.add(row["group"])
        overlaps[split] = {"exactR6": sorted(exact), "nearR6": sorted(near), "sharedSixCharacters": sorted(short)}
    if any(overlaps[s]["exactR6"] or overlaps[s]["nearR6"] for s in ("dev", "holdout")):
        raise ValueError("A new evaluation message matches R6 training")
    args.output.write_text(json.dumps(kept, ensure_ascii=False)+"\n")
    manifest = {
        "legacySha256": hashlib.sha256(args.legacy.read_bytes()).hexdigest(),
        "authoredSha256": hashlib.sha256(args.authored.read_bytes()).hexdigest(),
        "curatedIdsSha256": hashlib.sha256(args.output.read_bytes()).hexdigest(),
        "legacyRows": len(legacy), "normalizedUnique": len(group), "lexicalClusters": len(set(group.values())),
        "conflictGroups": len(conflicts),
        "conflicts": [{"normalized": key, "labels": sorted(map(str, signatures[key])),
                       "rows": [r["id"] for r in legacy if norm(r["text"]) == key]} for key in sorted(conflicts)],
        "curatedRows": len(kept),
        "new": {s: {"groups": len({r["group"] for r in authored if r["split"] == s}), "roles": Counter(f["role"] for r in authored if r["split"] == s for f in r["frames"])}
                for s in ("train", "dev", "holdout")},
        "r6Overlap": overlaps,
    }
    args.audit.write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+"\n")
    print(json.dumps({k:v for k,v in manifest.items() if k not in ("conflicts","r6Overlap")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
