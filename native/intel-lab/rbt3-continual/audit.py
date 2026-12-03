"""Audit independently authored groups, cross-split leakage and WordPiece span coverage."""
import argparse
from collections import Counter
import json
from pathlib import Path
import unicodedata

from transformers import BertTokenizerFast


def normalize(text):
    return "".join(c.lower() for c in unicodedata.normalize("NFKC",text) if c.isalnum())


def grams(text):
    return set(zip(text,text[1:]))


def u16(text):
    return len(text.encode("utf-16-le"))//2


def main():
    p=argparse.ArgumentParser()
    for n in ("records","prior","vocab","output"):
        p.add_argument(n,type=Path)
    a=p.parse_args()
    read=lambda path:[json.loads(l) for l in path.read_text().splitlines() if l]
    sets=read(a.records)
    old=read(a.prior)
    vocab=BertTokenizerFast(str(a.vocab),do_lower_case=True)
    train=[r for r in sets if r["split"]=="train"]
    audit={}
    representatives=[r for r in sets if r["style"]=="standard"]
    for split in ("train","dev","holdout"):
        rows=[r for r in sets if r["split"]==split]
        groups=[r for r in representatives if r["split"]==split]
        counts=Counter()
        total=Counter()
        known=Counter()
        unk=0
        tokens=0
        for row in rows:
            text=row["text"]
            tokenized=vocab(text,return_offsets_mapping=True,max_length=128,truncation=True)
            valid=[(u16(text[:s]),u16(text[:e])) for s,e in tokenized["offset_mapping"] if s<e]
            start,end=zip(*valid)
            unk+=tokenized["input_ids"].count(vocab.unk_token_id)
            tokens+=len(valid)
            for frame in row["frames"]:
                counts[frame["role"]]+=1
                for field in frame["fields"]:
                    kind=field["type"]
                    total[kind]+=1
                    known[kind]+=field["s"] in start and field["e"] in end
        audit[split]={"messages":len(rows),"groups":len({r["group"] for r in rows}),
                      "roles":counts,"fields":total,"wpExactRepresentable":known,
                      "unrecognizedTokens":unk,"tokens":tokens}
        if split not in ("dev","holdout"):
            continue
        across={(r["id"],normalize(r["text"])) for r in [*train,*old] if r["style"]=="standard"}
        if split=="holdout":
            across.update((r["id"],normalize(r["text"])) for r in representatives if r["split"]=="dev")
        refs=[(name,text,grams(text)) for name,text in across]
        warnings=[]
        max_seen=0
        for row in groups:
            text=normalize(row["text"])
            lengths=grams(text)
            top=max((len(lengths&g)/max(1,len(lengths|g)),name) for name,t,g in refs)
            max_seen=max(max_seen,top[0])
            if top[0]>=.65:
                warnings.append([row["id"],top[1],top[0]])
        audit[split].update(topBigramJaccard=max_seen,nearAtPoint65=warnings)
    a.output.write_text(json.dumps(audit,ensure_ascii=False,indent=2)+"\n")


if __name__=="__main__":
    main()
