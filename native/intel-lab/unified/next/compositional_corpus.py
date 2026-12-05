"""Add fictional speech-act and clause-composition contrasts from training-only task phrases."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import random
import re

from sequence_crf import canon, read, utf16_offsets

SEED = 91171
LIMITS = {"single": 180, "two-tasks": 180, "negation": 160, "quote": 160,
          "chat": 160, "mixed": 240, "conditional": 320, "exemption": 180}
DIVIDERS = ["，", "。", "；", "\n", ""]


def seed_tasks(rows):
    seen = {}
    for row in rows:
        if row["split"] != "train":
            continue
        offsets = {p: i for i, p in enumerate(utf16_offsets(row["text"]))}
        for frame in row["frames"]:
            if frame["role"] != "task":
                continue
            action = [f for f in frame["fields"] if f["type"] == "action"]
            objects = [f for f in frame["fields"] if f["type"] == "object"]
            if len(action) != 1 or len(objects) != 1 or action[0]["e"] != objects[0]["s"]:
                continue
            verb = row["text"][offsets[action[0]["s"]]:offsets[action[0]["e"]]]
            obj = row["text"][offsets[objects[0]["s"]]:offsets[objects[0]["e"]]]
            if not re.fullmatch(r"[\u3400-\u9fff]{1,8}", verb) or not re.fullmatch(r"[\u3400-\u9fff]{2,18}", obj):
                continue
            if re.search("不要|先别|不必|不用|无需|无须|不准|取消|改到|延期", verb + obj):
                continue
            seen.setdefault((verb, obj), row["group"])
    return sorted(seen)


def text_span(text):
    return utf16_offsets(text)[-1]


def build(parts, identifier):
    text = ""
    frames = []
    for segment, role, fields in parts:
        first = text_span(text)
        local = []
        for string, label in fields:
            start = first + text_span(segment)
            segment += string
            if label:
                local.append({"type": label, "s": start, "e": start + text_span(string)})
        text += segment
        if role:
            frames.append({"s": first, "e": text_span(text), "role": role, "fields": local, "parent": None})
    return {"id": identifier, "group": identifier, "split": "train", "style": "augmented",
            "sender": "official", "text": text, "frames": frames}


def task(action, obj, prefix="", prefix_type=None):
    return "", "task", [(prefix, prefix_type), (action, "action"), (obj, "object")]


def negation(action, obj, rng):
    marker = rng.choice(["这节课先不要", "请勿", "还没核实清楚先别", "这组手里的先不用", "目前暂且别"])
    if rng.random() < .3:
        return "", "negation", [(obj, "object"), (marker, "negative"), (action, "action")]
    return "", "negation", [(marker, "negative"), (action, "action"), (obj, "object")]


def quote(action, obj, rng):
    lead = rng.choice(["走廊那张纸写着", "别人刚才转发的是", "其他小组提过"])
    tail = rng.choice(["这个说法还没确认", "但老师没有发正式通知", "我们还不知道是不是原文"])
    return lead + "「" + action + obj + "」" + tail, "uncertain", []


def chat(action, obj, rng):
    head = rng.choice(["昨天回去路上还说以前要", "前两天我也特意去", "你记得我们昨天去"])
    tail = rng.choice(["原来根本用不上", "其实已经放回去了", "当时也是第一次碰到这样"])
    return head + action + obj + "，" + tail, None, []


def compose(kind, pair, next_pair, rng):
    action, obj = pair
    other, other_obj = next_pair
    divide = (rng.choice(DIVIDERS), None, [])
    if kind == "single":
        time = rng.choice(["下午活动开场以前", "明早第一段讲解前", "明天下午第一次轮值之后"])
        return [task(action, obj, time, "time")]
    if kind == "two-tasks":
        mode = rng.choice(["", "分组讨论结束以后", "午饭后第一轮登记时"])
        return [task(action, obj), divide, task(other, other_obj, mode, "time" if mode else None)]
    if kind == "negation":
        return [negation(action, obj, rng)]
    if kind == "quote":
        return [quote(action, obj, rng)]
    if kind == "chat":
        return [chat(action, obj, rng)]
    if kind == "mixed":
        guard = negation(action, obj, rng) if rng.random() < .60 else quote(action, obj, rng)
        good = task(other, other_obj, rng.choice(["另外请", "接下来", ""]))
        return [guard, divide, good] if rng.random() < .72 else [good, divide, guard]
    if kind == "conditional":
        prefix = rng.choice([
            "只要现场负责的人已经确认就", "如果拿到的校验卡反面有白点就",
            f"如果此前的通知说要{other}{other_obj}，只有在确认原通知后才",
            "走廊尽头的黄灯没亮的话就",
        ])
        if rng.random() < .25:
            return [("", "task", [(action, "action"), (obj, "object"),
                                  ("要等负责的人重新检查后才可以", "condition")])]
        return [task(action, obj, prefix, "condition")]
    subject = rng.choice(["昨天已经签过活动记录的同学", "已经领过试用品的小组", "能出示已核对的凭条的人"])
    done = "", "completed_exemption", [(subject, "audience"), ("不用再", "negative"), (action, "action"), (obj, "object")]
    return [done, divide, task(other, other_obj)]


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("training", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--exclude", type=Path, nargs="+", required=True)
    cli.add_argument("recipe", type=Path)
    args = cli.parse_args()
    originals = read(args.training)
    seeds = seed_tasks(originals)
    if len(seeds) < 30:
        raise ValueError("Need distinct audited synthetic seed phrases")
    protected = {canon(row["text"]) for file in args.exclude for row in read(file)}
    known = {canon(row["text"]) for row in originals}
    rng = random.Random(SEED)
    added = []
    counts = Counter()
    for kind, count in LIMITS.items():
        for _ in range(count * 30):
            pair, other = rng.sample(seeds, 2)
            if pair[1] == other[1]:
                continue
            parts = compose(kind, pair, other, rng)
            row = build(parts + [(rng.choice(["。", "。", "！", ""]), None, [])], f"aug-{kind}-{counts[kind] + 1:04}")
            if kind in {"quote", "chat"}:
                row["sender"] = "peer" if rng.random() < .5 else "official"
            key = canon(row["text"])
            if key in protected or key in known:
                continue
            known.add(key)
            counts[kind] += 1
            added.append(row)
            if counts[kind] == count:
                break
        if counts[kind] != count:
            raise ValueError(f"Could not obtain unique {kind} cases")
    rendered = "".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n" for row in originals + added).encode()
    args.output.write_bytes(rendered)
    recipe = {"seed": SEED, "base": hashlib.sha256(args.training.read_bytes()).hexdigest(), "seedPhrases": len(seeds),
              "added": counts, "digest": hashlib.sha256(rendered).hexdigest()}
    args.recipe.write_text(json.dumps(recipe, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(recipe, ensure_ascii=False))


if __name__ == "__main__":
    main()
