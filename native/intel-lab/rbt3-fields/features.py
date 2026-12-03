"""Cache frozen RBT3 features once for the shared CPU study."""
import argparse
from pathlib import Path
import sys

import torch
from transformers import BertTokenizerFast

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"exp4-continuation"))
from model import Student
from recover import sha
from train import index_offsets, rows


def examples(tokenizer, records, maxlen):
    for row in records:
        t=tokenizer(row["text"],return_offsets_mapping=True,truncation=True,max_length=maxlen)
        utf=index_offsets(row["text"])
        offsets=t.pop("offset_mapping")
        start={s:i for i,(s,e) in enumerate(offsets) if s<e}
        end={e:i for i,(s,e) in enumerate(offsets) if s<e}
        frames=[]
        for f in row["frames"]:
            labels=[(span["type"],start[utf[span["s"]]],end[utf[span["e"]]]) for span in f["fields"]
                    if utf[span["s"]] in start and utf[span["e"]] in end]
            frames.append((start.get(utf[f["s"]]),end.get(utf[f["e"]]),f["parent"],f.get("sharedTime",False),f["role"],labels))
        yield {"id":row["id"],"group":row["group"],"split":row["split"],"source":row["sender"],
               "ids":t["input_ids"],"frames":frames,"fieldOnly":row.get("fieldOnly",False)}


@torch.no_grad()
def main():
    p=argparse.ArgumentParser()
    for key in ("checkpoint","vocab","records","output"):
        p.add_argument(key,type=Path)
    p.add_argument("--small",action="store_true",help="Cache only the first 1000 training groups and dev")
    p.add_argument("--threads",type=int,default=2)
    a=p.parse_args()
    torch.set_num_threads(a.threads)
    model=torch.load(a.checkpoint,map_location="cpu",weights_only=True)
    network=Student(True,model["config"]).eval()
    network.load_state_dict(model["state_dict"],strict=True)
    tok=BertTokenizerFast(str(a.vocab),do_lower_case=True)
    picked=[r for r in rows(a.records) if r["split"]!="holdout" and (not a.small or not r["group"].startswith("r10-sim-")
            or int(r["group"].split("-")[-1])<=673)]
    data=sorted(examples(tok,picked,128),key=lambda r:len(r["ids"]))
    for at in range(0,len(data),16):
        batch=data[at:at+16]
        width=len(batch[-1]["ids"])
        ids=torch.tensor([item["ids"]+[0]*(width-len(item["ids"])) for item in batch])
        hidden=network.enc(ids,attention_mask=ids.ne(0),token_type_ids=torch.zeros_like(ids)).last_hidden_state.cpu()
        for i,row in enumerate(batch):
            row["hidden"]=hidden[i,:len(row["ids"])].to(torch.float16).contiguous()
        if at%1024==0:
            print(at,len(data),flush=True)
    a.output.parent.mkdir(parents=True,exist_ok=True)
    torch.save({"lineage":{"checkpoint":sha(a.checkpoint),"data":sha(a.records),"tokenizer":sha(a.vocab)},
                "examples":data},a.output)


if __name__=="__main__":
    main()
