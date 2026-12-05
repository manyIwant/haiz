"""Compile the new independent fictional scenario set. No model execution."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path

directory = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("field_data", directory.parent / "rbt3-fields/data.py")
data = importlib.util.module_from_spec(spec)
spec.loader.exec_module(data)

def extract(text, field):
    return text.encode("utf-16-le")[field["s"] * 2:field["e"] * 2].decode("utf-16-le")

def prepare(fixture=directory / "scenarios.tsv", expected_count=36, *, legacy_category_history=False):
    threads = {}
    rows = []
    entries = [line.split("\t") for line in fixture.read_text(encoding="utf-8").splitlines()
               if line and not line.startswith("#")]
    referenced = {(thread, review) for _, thread, _, _, _, review, _, _ in entries if review != "no"}
    for idx, thread, kind, style, actor, review, subject, label in entries:
        role, _, assigned = actor.partition(":")
        sender = {"state": "unknown"} if role == "unknown" else {"state": "confirmed", "assignment": {"role": {"rep": "representative"}.get(role, role)}}
        if role == "unknown" and assigned == "teacher":
            sender["hint"] = "teacher"
        if assigned and role != "unknown":
            sender["assignment"]["subject"] = assigned
        event_time = "2026-11-30T18:00:00+08:00" if len(threads.get(thread, ())) else "2026-11-30T16:00:00+08:00"
        queue = threads.setdefault(thread, [])
        group = "虚构校园/" + thread
        target = None if review == "no" else "event-" + review
        if target and not legacy_category_history and all(item["id"] != target for item in queue):
            raise ValueError(f"Unknown prior history target {review!r} in thread {thread!r} for {idx!r}")
        source = "official" if role == "teacher" else "peer" if role == "peer" else "unknown"
        row = data.parse_line(label, "unified-" + idx, "scenario", style) if not label.startswith("CHAT ") else {
            "text": label[5:], "frames": [], "style": style, "id": "unified-" + idx + "/standard", "group": "unified-" + idx, "split": "scenario"
        }
        row.update(now=event_time, thread=thread, channel=group, category=kind, sender=source,
                   senderContext=sender, events=list(queue), target=target,
                   contextSubject=None if subject=="-" else subject)
        if kind == "连续消息" or (not legacy_category_history and (thread, idx) in referenced):
            tasks = [frame for frame in row["frames"] if frame["role"] == "task"]
            if len(tasks) != 1:
                raise ValueError(f"History source {idx!r} in thread {thread!r} must have exactly one task")
            frame = tasks[0]
            obj = next(f for f in frame["fields"] if f["type"]=="object")
            queue.append(dict(id="event-"+idx, title=extract(row["text"], obj), subject=assigned or None,
                              group=group, lastMentionAt=1796025600000, status="active"))
        rows.append(row)
    assert len(rows) == expected_count and len({data.norm(r["text"]) for r in rows}) == expected_count
    return rows

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("output", type=Path)
    p.add_argument("--train", type=Path, nargs="+", default=[])
    p.add_argument("--fixture", type=Path, default=directory / "scenarios.tsv")
    p.add_argument("--count", type=int, default=36)
    p.add_argument("--legacy-category-history", action="store_true",
                   help="Reproduce archived fixtures compiled before explicit history targets were registered.")
    args = p.parse_args()
    rows = prepare(args.fixture, args.count, legacy_category_history=args.legacy_category_history)
    normalized = {data.norm(row["text"]) for row in rows}
    for file in args.train:
        overlap = 0
        n = 0
        with file.open(encoding="utf-8") as reader:
            for line in reader:
                row = json.loads(line)
                body = row.get("text") or row.get("clause")
                if not isinstance(body, str):
                    continue
                n += 1
                overlap += data.norm(body) in normalized
        print(f"{file.name}: {n} checked; {overlap} overlaps")
        if overlap:
            raise ValueError("Evaluation overlaps a supplied training corpus")
    payload = ("".join(json.dumps(row, ensure_ascii=False, separators=(",", ":"))+"\n" for row in rows)).encode()
    args.output.write_bytes(payload)
    print(len(rows), hashlib.sha256(payload).hexdigest())
