"""Create source-only interventions of a frozen synthetic notification suite."""
import argparse
import hashlib
import json
from pathlib import Path

PROFILES = {
    "unconfirmed": ("unknown", {"state": "unknown"}),
    "hinted-teacher": ("unknown", {"state": "unknown", "hint": "teacher"}),
    "confirmed-peer": ("peer", {"state": "confirmed", "assignment": {"role": "peer"}}),
}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("frozen", type=Path)
    cli.add_argument("dest", type=Path)
    args = cli.parse_args()
    rows = [json.loads(line) for line in args.frozen.read_text(encoding="utf-8").splitlines()]
    if not rows or any(row["sender"] != "official" or row["senderContext"] !=
                       {"state": "confirmed", "assignment": {"role": "teacher"}} or row["target"] is not None or
                       row["events"] or row["split"] != "scenario" for row in rows):
        raise ValueError("Source pairs need a frozen, confirmed teacher suite of synthetic independent notices")
    args.dest.mkdir(parents=True, exist_ok=True)
    fingerprints = {"confirmed-teacher": hashlib.sha256(args.frozen.read_bytes()).hexdigest()}
    for name, (sender, context) in PROFILES.items():
        varied = [{**row, "sender": sender, "senderContext": context} for row in rows]
        payload = "".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n" for row in varied).encode()
        (args.dest / (name + ".jsonl")).write_bytes(payload)
        fingerprints[name] = hashlib.sha256(payload).hexdigest()
    (args.dest / "fingerprints.json").write_text(json.dumps(fingerprints, indent=2) + "\n")


if __name__ == "__main__":
    main()
