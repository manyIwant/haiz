"""Generate reviewed-by-schema fictional scenarios and import optional UD supervision."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import random
import re
import unicodedata

ROOT = Path(__file__).parent
HEAD = ("action","object","time","requirement","audience","negative","condition","target","location","exemption")
ROLES = dict(T="task", O="shared_object", R="requirement", E="conditional_exemption",
             F="completed_exemption", N="negation", U="uncertain", D="defer", C="cancel", M="reschedule")
TAGS = {"a":"action","o":"object","t":"time","r":"requirement","e":"audience","n":"negative",
        "c":"condition","x":"target","l":"location","f":"exemption"}
NORMALIZE = re.compile(r"[^\w]+", re.UNICODE)


def utf16(text):
    return len(text.encode("utf-16-le")) // 2


def norm(text):
    return NORMALIZE.sub("", unicodedata.normalize("NFKC", text)).lower()


def parse_line(line, group, split, style):
    body, _, history = line.partition("##")
    sender = "official" if body.startswith("! ") else "peer" if body.startswith("? ") else "unknown"
    if sender != "unknown":
        body = body[2:]
    text, frames = "", []
    sep = "，" if style == "standard" else ""
    for raw in body.split("|"):
        attrs, material = raw.strip().split(" ", 1)
        code, shared, parent = re.fullmatch(r"([A-Z])(\+)?(?:@(\d+))?", attrs).groups()
        if frames:
            text += sep
        start, fields = utf16(text), []
        for match in re.finditer(r"(?:^| )([a-z]):(.+?)(?= [a-z]:|$)", material):
            key, content = match.groups()
            begin = utf16(text)
            text += content
            if key != "u":
                fields.append(dict(type=TAGS[key], s=begin, e=utf16(text)))
        assert utf16(text) > start, (group, raw)
        if parent is not None and int(parent) >= len(frames):
            raise ValueError((group, "forward parent"))
        frames.append(dict(s=start, e=utf16(text), role=ROLES[code], fields=fields,
                           parent=int(parent) if parent is not None else None, **({"sharedTime":True} if shared else {})))
    if style == "standard":
        text += "。"
    row = dict(id=f"{group}/{style}", group=group, split=split, style=style, sender=sender, text=text, frames=frames)
    if history:
        row["events"] = [dict(id=f"{group}-h{i}", title=title.strip(), lastMentionAt=1795951800000)
                         for i,title in enumerate(history.split("::"))]
        if sender == "official":
            row["target"] = row["events"][0]["id"]
    return row


def authored(file="evaluation.txt", default="dev"):
    current = default
    prefix = "r10" if file=="evaluation.txt" else f"r10-{Path(file).stem}"
    for i, line in enumerate((ROOT/file).read_text().splitlines()):
        if line.startswith("# "):
            current = line[2:]
        elif line.strip():
            for variant in ("standard", "none"):
                yield parse_line(line, f"{prefix}-{current}-{i}", current, variant)


def simulate(total=5000):
    scenarios = [line.split("\t") for line in (ROOT/"scenarios.tsv").read_text().splitlines() if line]
    rng = random.Random(1910)
    cases = [(i,j,k) for i,row in enumerate(scenarios) for j,other in enumerate(scenarios)
             if row[0] != other[0] for k in range(12)]
    rng.shuffle(cases)
    used = set()
    for i,j,k in cases:
        _,a,o,b,t,c,l,e,r = scenarios[i]
        _,d,p,q,v,w,m,f,h = scenarios[j]
        # A case changes the plan graph: eligibility, event ordering, ownership, or change authority.
        plans = (
            f"T c:{c} t:{t} l:{l} a:{a} o:{o} | R@0 r:{r} | T t:{v} a:{d} o:{p}",
            f"T e:{e} a:{a} o:{o} c:{c} | T l:{m} t:{v} a:{d} o:{p} | R@1 r:{h}",
            f"T t:{t} a:{a} o:{o} | O@0 o:{b} u:也一样 | T t:{v} l:{m} a:{d} o:{p}",
            f"T t:{t} a:{a} o:{o} | T+@0 l:{m} a:{d} o:{p} | R@0 r:{r}",
            f"T c:{c} a:{a} o:{o} | T c:{w} t:{v} a:{d} o:{p} | R@1 r:{h}",
            f"T t:{t} l:{l} a:{a} o:{o} | E e:{e} f:可以免办 n:不用再跑一趟 | T t:{v} a:{d} o:{p}",
            f"U u:群里有人猜 x:{p} n:可能作废 | T t:{t} l:{l} a:{a} o:{o} | R@1 r:{r}",
            f"N n:先别 a:{a} o:{o} | T t:{v} a:{d} o:{p} | R@1 r:{h}",
            f"T t:{t} e:{e} a:{a} o:{o} | T t:{v} a:{d} o:{p} | R@0 r:{r}",
            f"! M u:安排改一下 x:{o} a:挪到 t:{v} | T t:{t} a:{d} o:{p}##{o}安排::{b}簿::旧{p}通知",
            f"? U x:{o} u:听说 a:挪到 t:{v} n:还不一定 | T a:{d} o:{p} l:{m}##{o}安排::{b}簿",
            f"T u:大家留意 c:{c} l:{l} a:{a} o:{o} | O@0 o:{b} | T t:{v} a:{d} o:{p} | R@2 r:{h}",
        )
        # Ensure variants that differ only in formatting never add to the group count.
        style = "none" if random.Random(1910+len(used)).random()<.52 else "standard"
        row = parse_line(plans[k],f"r10-sim-{len(used)+1:04d}","train",style)
        key = norm(row["text"])
        if key in used:
            continue
        used.add(key)
        yield row
        if len(used) == total:
            return
    raise ValueError("Insufficient distinct scenario messages")


def ud(path, limit=1000):
    """CC BY-SA 4.0: only exact surface-form VERB and obj/iobj/obl:tmod annotations."""
    candidates = []
    for sentence in path.read_text().split("\n\n"):
        lines = sentence.splitlines()
        raw = next((l[9:] for l in lines if l.startswith("# text = ")), None)
        if not raw or len(raw)>110:
            continue
        fields, at, usable = [], 0, True
        for line in lines:
            if line.startswith("#") or not line:
                continue
            values=line.split("\t")
            if len(values)<8 or not values[0].isdigit():
                continue
            word, upos, relation = values[1],values[3],values[7]
            start=raw.find(word,at)
            if start<0:
                usable=False
                break
            at=start+len(word)
            kind = "action" if upos=="VERB" else "object" if relation in ("obj","iobj") else "time" if relation=="obl:tmod" else None
            if kind:
                fields.append(dict(type=kind,s=utf16(raw[:start]),e=utf16(raw[:at])))
        if usable and len(fields)>1:
            candidates.append((raw,fields))
    random.Random(1910).shuffle(candidates)
    for i,(text,fields) in enumerate(candidates[:limit]):
        yield dict(id=f"ud-{i}",group=f"ud-{i}",split="transfer",style="standard",sender="unknown",text=text,
                   fieldOnly=True,frames=[dict(s=0,e=utf16(text),role="task",fields=fields,parent=None)])


def main():
    p=argparse.ArgumentParser()
    p.add_argument("prior",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--ud",type=Path)
    p.add_argument("--extended-holdout",action="store_true")
    a=p.parse_args()
    prior=[json.loads(l) for l in a.prior.read_text().splitlines()]
    original=[r for r in prior if r["split"]=="train"]
    sim=list(simulate())
    evaluation=list(authored())
    if a.extended_holdout:
        evaluation+=list(authored("challenge.txt","holdout"))
    rows=original+sim+evaluation+(list(ud(a.ud)) if a.ud else [])
    check={}
    for row in rows:
        k=norm(row["text"])
        old=check.get(k)
        if old and row["split"]!=old and "transfer" not in (row["split"],old):
            raise ValueError(f"Split overlap {row['id']}")
        check[k]=row["split"]
    payload="".join(json.dumps(r,ensure_ascii=False)+"\n" for r in rows)
    a.output.write_text(payload)
    groups={s:len({r["group"] for r in rows if r["split"]==s}) for s in ("train","dev","holdout","transfer")}
    print(json.dumps(dict(sha256=hashlib.sha256(payload.encode()).hexdigest(),
                          legacyGroups=len({r["group"] for r in original}),simulatedGroups=len(sim),groups=groups,
                          roles=Counter(f["role"] for r in sim for f in r["frames"])),ensure_ascii=False))


if __name__=="__main__":
    main()
