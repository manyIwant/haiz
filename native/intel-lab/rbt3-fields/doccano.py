"""Import Doccano relation exports using explicit anchors and review status."""
import argparse
from collections import defaultdict
import json
from pathlib import Path

from data import HEAD, ROLES, utf16


def convert(row, offsets):
    text=row["text"]
    meta=row.get("meta",{})
    if not meta.get("reviewed") or meta.get("provenance") not in ("fictional","authorized-deidentified"):
        raise ValueError("Export requires reviewed provenance and a group ID")
    group=meta["group"]
    entities={e["id"]:e for e in row["entities"]}
    if len(entities)!=len(row["entities"]):
        raise ValueError(f"{group}: duplicate span IDs")

    def span(item):
        s,e=item["start_offset"],item["end_offset"]
        if offsets=="codepoint":
            if not 0<=s<e<=len(text):
                raise ValueError((group,s,e))
            return utf16(text[:s]),utf16(text[:e])
        valid={utf16(text[:i]) for i in range(len(text)+1)}
        if s>=e or s not in valid or e not in valid:
            raise ValueError((group,s,e))
        return s,e

    related=defaultdict(list)
    for relation in row["relations"]:
        parent,child=relation["from_id"],relation["to_id"]
        if parent not in entities or child not in entities:
            raise ValueError((group, "unknown relation endpoint"))
        related[child].append((parent,relation["type"]))
    anchors=sorted((e for e in entities.values() if e["label"].startswith("frame:")),key=span)
    index={e["id"]:i for i,e in enumerate(anchors)}
    memberships=defaultdict(list)
    for item in entities.values():
        label=item["label"]
        if not label.startswith("field:"):
            continue
        name=label.split(":",1)[1]
        s,e=span(item)
        owners=[a for a,k in related[item["id"]] if k=="has_field"]
        if name not in HEAD or not owners or any(a not in index for a in owners):
            raise ValueError((group, "field without a valid owner", item["id"]))
        for owner in owners:
            memberships[owner].append(dict(type=name,s=s,e=e))
    frames=[]
    for i,item in enumerate(anchors):
        role=item["label"].split(":",1)[1]
        owners=[(index.get(a,-1),k) for a,k in related[item["id"]] if k in ("parent","inherits_time")]
        if role not in ROLES.values() or len(owners)>1 or owners and not 0<=owners[0][0]<i:
            raise ValueError((group, "invalid role or parent", item["id"]))
        s,e=span(item)
        frames.append(dict(s=s,e=e,role=role,fields=memberships[item["id"]],
                           parent=owners[0][0] if owners else None,
                           sharedTime=bool(owners and owners[0][1]=="inherits_time")))
    if not frames:
        raise ValueError(f"{group}: no frame annotations")
    sender=meta.get("sender","unknown")
    if sender not in ("unknown","peer","official"):
        raise ValueError(f"{group}: invalid provenance of sender")
    return {"id":str(row["id"]),"group":group,"text":text,"sender":sender,"frames":frames,
            "split":"external","style":meta.get("style","standard")}


def main():
    p=argparse.ArgumentParser()
    p.add_argument("source",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--offsets",choices=("utf16","codepoint"),required=True)
    a=p.parse_args()
    rows=[convert(json.loads(line),a.offsets) for line in a.source.read_text().splitlines() if line]
    a.output.write_text("".join(json.dumps(r,ensure_ascii=False)+"\n" for r in rows))


if __name__=="__main__":
    main()
