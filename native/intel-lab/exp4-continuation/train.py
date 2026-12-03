"""Continue release-derived Exp.4 or RBT3 weights with legacy replay and structure supervision."""
import argparse
from collections import defaultdict
import json
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import platform
import random
import resource
import time

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F
from transformers import BertTokenizerFast

from model import FIELDS, INPUTS, KIND, NEW, OLD, REL, ROLE, STRUCT, Student
from recover import session, sha, parity

legacy_export = spec_from_file_location("haiz_r6_export", Path(__file__).resolve().parent.parent / "r6/train.py")
legacy_export_module = module_from_spec(legacy_export)
legacy_export.loader.exec_module(legacy_export_module)
quantize_weights = legacy_export_module.quantize_weights

STRATEGIES = ("continued", "frozen", "partial", "full", "partial-no-replay", "partial-no-kd")
ROLE_MAP = dict(zip(STRUCT, ("item","attach","attach","exempt","exempt","none","none","none","cancel","reschedule")))
SEQUENCE = ("boundary", "structure", "field", "shared", "parent", "anchor")


def rows(path):
    return [json.loads(line) for line in path.read_text().splitlines() if line]


def index_offsets(text):
    values = {0:0}
    j = 0
    for i,ch in enumerate(text, 1):
        j += 2 if ord(ch) > 65535 else 1
        values[j] = i
    return values


def notification(tokenizer, row):
    text = row["text"]
    annot = "frames" in row
    gold = row["frames"] if annot else row["units"]
    encoded = tokenizer(text,return_offsets_mapping=True,truncation=True,max_length=128)
    offsets = encoded.pop("offset_mapping")
    indices = index_offsets(text)
    size = len(offsets)
    active = [i for i,(s,e) in enumerate(offsets) if s < e]
    spans = {s:i for i,(s,e) in enumerate(offsets) if s < e}
    target = {key: [-100]*size for key in SEQUENCE}
    for i in active:
        target["boundary"][i] = 0
        if annot:
            target["field"][i] = 0
    starts = [spans.get(indices[u["s"]]) for u in gold]
    for i,(unit,at) in enumerate(zip(gold,starts)):
        if at is not None:
            target["boundary"][at] = int(i > 0)
        if not annot or at is None:
            continue
        label = unit["role"]
        target["structure"][at] = STRUCT.index(label)
        if label == "task":
            target["shared"][at] = int(unit.get("sharedTime",False))
        if label in ("task","cancel","reschedule"):
            target["anchor"][at] = 1
        parent = unit.get("parent")
        if parent is not None and starts[parent] is not None:
            target["parent"][at] = starts[parent]
    if annot:
        for unit in gold:
            for field in unit["fields"]:
                s,e = indices[field["s"]],indices[field["e"]]
                label = 1+2*FIELDS.index(field["type"])
                inside = [i for i in active if offsets[i][0] >= s and offsets[i][1] <= e]
                for order,i in enumerate(inside):
                    target["field"][i] = label + int(order > 0)
    return {**encoded,**target,"role":-100,"kind":-100,"history":-100,"row":row["id"],"mode":"whole",
            "fieldsAnnotated":annot,"teacher":None}


def pair(tokenizer, prev, text, role=None, kind=None, history=-100):
    inputs = tokenizer(prev or "无",text,truncation=True,max_length=64)
    return {**inputs,"role":ROLE.index(role) if role else -100,"kind":KIND.index(kind) if kind in KIND else -100,
            "history":history,"mode":"history" if history >= 0 else "pair","teacher":None,
            **{name: [-100]*len(inputs["input_ids"]) for name in SEQUENCE}}


def pad(batch):
    width = max(len(r["input_ids"]) for r in batch)
    seq = {}
    for key in (*INPUTS,*SEQUENCE):
        fill = 0 if key in INPUTS else -100
        seq[key] = torch.tensor([r[key]+[fill]*(width-len(r[key])) for r in batch])
    for key in ("role","kind","history"):
        seq[key] = torch.tensor([r[key] for r in batch])
    return seq


def select_pairs(pool, maximum, seed):
    bucket = defaultdict(list)
    for row in pool:
        bucket[row["role"]].append(row)
    rng = random.Random(seed)
    quota = max(1,maximum//len(bucket))
    selected = []
    for group in bucket.values():
        selected.extend(rng.sample(group,min(quota,len(group))))
    return selected


def caches_teacher(engine, examples):
    for start in range(0,len(examples),32):
        chunk = examples[start:start+32]
        batch = pad(chunk)
        output = engine.run(list(OLD),{key: batch[key].numpy() for key in INPUTS})
        for i, row in enumerate(chunk):
            n = len(row["input_ids"])
            row["teacher"] = (output[0][i],output[1][i],output[2][i,:n])


def ce(logits, y, weights=None):
    n = logits.shape[-1]
    loss = F.cross_entropy(logits.reshape(-1,n),y.flatten(),ignore_index=-100,weight=weights,reduction="sum")
    return loss / (y>=0).sum().clamp(min=1)


def kl(z,y):
    if not z.numel():
        return z.sum()
    temperature = 2.
    return F.kl_div(F.log_softmax(z/temperature,-1),F.softmax(y/temperature,-1),
                    reduction="batchmean")*temperature**2


def loss(model, batch, examples, replay, kd):
    values = model(*(batch[key] for key in INPUTS))
    role, kind, boundary = values[:3]
    device = role.device
    weights = torch.tensor([1.,3.],device=device)
    old = .65*ce(role,batch["role"])+.45*ce(kind,batch["kind"])+ce(boundary,batch["boundary"],weights)
    if model.structure:
        roles, fields, shared, query, key, history = values[3:]
        width = query.shape[1]
        predecessors = torch.ones((width,width),device=device,dtype=torch.bool).tril(-1)
        relation = (query@key.transpose(1,2))/(REL**.5)
        allowed = (batch["anchor"][:,None,:] == 1)&predecessors[None,:,:]
        relation = relation.masked_fill(~allowed,-1e4)
        field_weights = torch.ones(fields.shape[-1],device=device)
        field_weights[0] = .4
        structure = ce(roles,batch["structure"])+.85*ce(fields,batch["field"],field_weights)
        structure = structure+.40*ce(shared,batch["shared"])+.50*ce(relation,batch["parent"])+.70*ce(history,batch["history"])
    else:
        structure = old*0
    if kd:
        paired = [i for i,r in enumerate(examples) if r["mode"]=="pair" and r["teacher"] is not None]
        if paired:
            teacher_r = torch.from_numpy(np.stack([examples[i]["teacher"][0] for i in paired])).to(device)
            teacher_k = torch.from_numpy(np.stack([examples[i]["teacher"][1] for i in paired])).to(device)
            pair_index = torch.tensor(paired,device=device)
            old = old+.70*kl(role[pair_index],teacher_r)+.45*kl(kind[pair_index],teacher_k)
        soft = [(i,r["teacher"][2]) for i,r in enumerate(examples) if r["mode"]=="whole" and r["teacher"] is not None]
        if soft:
            selected = torch.cat([boundary[i,:len(t)] for i,t in soft])
            expected = torch.from_numpy(np.concatenate([t for _,t in soft])).to(device)
            use = torch.cat([batch["boundary"][i,:len(t)]>=0 for i,t in soft])
            old = old+.60*kl(selected[use],expected[use])
    return old+structure


@torch.no_grad()
def forward_rows(model, examples, device):
    model.eval()
    out = []
    for j in range(0,len(examples),32):
        chunk = examples[j:j+32]
        data = pad(chunk)
        pred = model(*(data[key].to(device) for key in INPUTS))
        arrays = [x.cpu().numpy() for x in pred]
        for i,row in enumerate(chunk):
            size = len(row["input_ids"])
            out.append(tuple(a[i,:size] if a.ndim==3 else a[i] for a in arrays))
    return out


def evaluate(outputs, examples, threshold=.8):
    boundary_scores = []
    correct = defaultdict(int)
    total = defaultdict(int)
    for arrays,example in zip(outputs,examples):
        for i,key in ((0,"role"),(1,"kind"),(3,"structure"),(4,"field"),(5,"shared"),(8,"history")):
            if i>=len(arrays):
                continue
            y = np.asarray(example[key])
            valid = y>=0 if key!="field" else y>0
            predicted = arrays[i].argmax(-1)
            correct[key] += int(((predicted==y)&valid).sum())
            total[key] += int(valid.sum())
        y = np.asarray(example["boundary"])
        logits = arrays[2]
        keep = y>=0
        margin = logits[:,1]-logits[:,0]
        boundary_scores.append(np.stack([margin[keep],y[keep]],axis=1))
    scores = np.concatenate(boundary_scores)
    picked = scores[:,0]>=np.log(threshold/(1-threshold))
    gold = scores[:,1]==1
    tp,fp,fn = sum(picked&gold),sum(picked&~gold),sum(~picked&gold)
    return {"boundaryF1":float(2*tp/max(1,2*tp+fp+fn)),
            **{key: [correct[key],total[key]] for key in total if total[key]}}


def main():
    p = argparse.ArgumentParser()
    for key in ("checkpoint","teacher","vocab","records","r6","curated","clauses","output"):
        p.add_argument(key,type=Path)
    p.add_argument("--strategy",choices=STRATEGIES,required=True)
    p.add_argument("--seed",type=int,default=847)
    p.add_argument("--epochs",type=int,default=5)
    p.add_argument("--threads",type=int,default=2)
    p.add_argument("--device",choices=("cpu","mps"),default="cpu")
    p.add_argument("--max-steps-per-epoch",type=int,default=0)
    args = p.parse_args()
    if args.epochs<1 or args.threads<1:
        p.error("Positive epoch and thread counts required")
    if args.device=="mps" and not torch.backends.mps.is_available():
        p.error("MPS unavailable")
    seed = args.seed
    torch.manual_seed(seed)
    torch.set_num_threads(args.threads)
    rng = random.Random(seed)
    device = torch.device(args.device)
    ckpt = torch.load(args.checkpoint,map_location="cpu",weights_only=True)
    metadata = ckpt["metadata"]
    if sha(args.teacher)!=metadata["teacherSha256"] or sha(args.vocab)!=metadata["tokenizerSha256"]:
        raise ValueError("Weight, teacher and tokenizer lineage differ")
    tok = BertTokenizerFast(str(args.vocab),do_lower_case=True)
    structure = args.strategy!="continued"
    model = Student(structure,ckpt["config"])
    init = model.load_state_dict(ckpt["state_dict"],strict=False)
    expected = {k for k in model.state_dict() if k.split(".")[0] in ("struct","field","shared","query","key","history")}
    if init.unexpected_keys or set(init.missing_keys)!=expected:
        raise ValueError(f"Missing a previously learned parameter: {init}")
    start_mode = args.strategy.split("-")[0]
    for name,param in model.named_parameters():
        head = name.split(".")[0]
        if start_mode == "frozen":
            param.requires_grad_(head in ("struct","field","shared","query","key","history"))
        elif start_mode == "partial":
            layer = ckpt["config"]["num_hidden_layers"]-1
            param.requires_grad_(head!="enc" or name.startswith(f"enc.encoder.layer.{layer}."))
    model.to(device)
    authored = rows(args.records)
    train = [r for r in authored if r["split"]=="train"]
    dev = [r for r in authored if r["split"]=="dev"]
    whole_train = [notification(tok,r) for r in train]
    pair_train = []
    history_train = []
    history_dev = []
    for examples,out in ((train,history_train),(dev,history_dev)):
        for row in examples:
            for event in row.get("events",[]):
                out.append(pair(tok,event["title"],row["text"],history=int(event["id"]==row.get("target"))))
    for row in train:
        text = row["text"].encode("utf-16-le")
        prev = ""
        for unit in row["frames"]:
            content = text[2*unit["s"]:2*unit["e"]].decode("utf-16-le")
            pair_train.append(pair(tok,prev,content,ROLE_MAP[unit["role"]]))
            prev = content
    curated = set(json.loads(args.curated.read_text()))
    legacy_src = rows(args.r6)
    by_id = [r for r in legacy_src if r["id"] in curated]
    boundary_replay = [notification(tok,r) for r in rng.sample(by_id,min(440,len(by_id)))]
    clause_rows = rows(args.clauses)
    old_pairs = [pair(tok,r["prev"],r["text"],r["role"],r.get("kind")) for r in
                 select_pairs([r for r in clause_rows if r["split"]=="train"],640,seed)]
    dev_data = [notification(tok,r) for r in dev]+history_dev
    retention = [notification(tok,r) for r in legacy_src if r["split"]=="regression"] + [
        pair(tok,r["prev"],r["text"],r["role"],r.get("kind")) for r in clause_rows if r["split"] in ("val","val-hand","val-hand4")]
    retention += [notification(tok,r) for r in legacy_src if r["split"]=="holdout"][::4]
    replay = args.strategy!="partial-no-replay"
    kd = args.strategy not in ("partial-no-kd","partial-no-replay","frozen")
    engine = session(args.teacher)
    if kd:
        caches_teacher(engine,old_pairs+boundary_replay)
    params = list(model.named_parameters())
    encoder = [v for name,v in params if name.startswith("enc.") and v.requires_grad]
    other = [v for name,v in params if not name.startswith("enc.") and v.requires_grad]
    old_width = ckpt["config"]["hidden_size"]
    opt = torch.optim.AdamW([{"params":encoder,"lr":1e-5 if old_width==256 else 8e-6},
                             {"params":other,"lr":2.5e-4 if structure else 4e-5}])
    epoch_train = len(whole_train)
    batch_n = 16 if old_width==256 else 12
    curves = []
    began = time.perf_counter()
    for epoch in range(args.epochs):
        model.train()
        if start_mode=="frozen":
            model.enc.eval()
            model.drop.eval()
        picked = list(whole_train)
        picked += rng.sample(pair_train,min(len(pair_train),epoch_train//2))
        if structure:
            picked += history_train*2
        if replay:
            picked += rng.sample(old_pairs,min(len(old_pairs),epoch_train//2))
            picked += rng.sample(boundary_replay,min(len(boundary_replay),epoch_train//2))
        rng.shuffle(picked)
        loss_sum = 0.
        n = 0
        for start in range(0,len(picked),batch_n):
            chunk = picked[start:start+batch_n]
            batch = {k:v.to(device) for k,v in pad(chunk).items()}
            opt.zero_grad()
            nll = loss(model,batch,chunk,replay,kd)
            nll.backward()
            nn.utils.clip_grad_norm_(model.parameters(),1.)
            opt.step()
            loss_sum += float(nll.detach())
            n += 1
            if args.max_steps_per_epoch and n>=args.max_steps_per_epoch:
                break
        record = {"epoch":epoch+1,"steps":n,"loss":loss_sum/n,
                  "dev":evaluate(forward_rows(model,dev_data,device),dev_data)}
        curves.append(record)
        print(json.dumps(record),flush=True)
    training_seconds = time.perf_counter()-began
    args.output.mkdir(parents=True,exist_ok=True)
    outputs = (*OLD,*NEW) if structure else OLD
    model.cpu().eval()
    prefix = args.output
    final = {"base":metadata,"strategy":args.strategy,"config":ckpt["config"],"seed":seed}
    torch.save({"state_dict":model.state_dict(),"config":ckpt["config"],"metadata":final},prefix/"model.pt")
    fixture = pad(dev_data[:8])
    inputs = tuple(fixture[key] for key in INPUTS)
    fp32,quantized = prefix/"model.fp32.onnx",prefix/"model.onnx"
    dyn = {key: {0:"batch"} if key in ("role_logits","kind_logits","history_logits") else {0:"batch",1:"tokens"}
           for key in (*INPUTS,*outputs)}
    torch.onnx.export(model,inputs,fp32,input_names=list(INPUTS),output_names=list(outputs),
                      opset_version=17,dynamic_axes=dyn,dynamo=False)
    quant_count = quantize_weights(fp32,quantized)
    fp_session, int_session = session(fp32), session(quantized)
    samples = dict(zip(INPUTS,[x.numpy() for x in inputs]))
    with torch.no_grad(): raw = [x.numpy() for x in model(*inputs)]
    original,compressed = fp_session.run(None,samples),int_session.run(None,samples)
    error = max(float(np.max(np.abs(x-y))) for x,y in zip(raw,original))
    if error>.001 or not all(np.isfinite(x).all() for x in compressed):
        raise ValueError(f"ONNX precision regression: {error}")
    tempo = []
    for _ in range(24):
        point = time.perf_counter()
        int_session.run(None,{key:values[:1] for key,values in samples.items()})
        tempo.append(1000*(time.perf_counter()-point))
    meta = {"name":prefix.name,"bytes":quantized.stat().st_size,"sha256":sha(quantized),"roles":ROLE,"kinds":KIND,
            "maxLen":64,"boundaryMaxLen":128,"tBoundary":.80 if old_width==256 else .35,
            "t":{"none":.6,"item":.6,"op":.6,"attach":.7,"kind":.5},"outputs":outputs,
            "structureRoles":STRUCT,"fields":FIELDS,"relationWidth":REL,"tokenizerSha256":sha(args.vocab)}
    (prefix/"clause-model.json").write_text(json.dumps(meta,indent=2)+"\n")
    (prefix/"vocab.txt").write_bytes(args.vocab.read_bytes())
    report = {**final,"hashes":{"records":sha(args.records),"legacy":sha(args.r6),"curation":sha(args.curated),"pairs":sha(args.clauses),
                  "checkpoint":sha(args.checkpoint),"int8":sha(quantized)},
        "threads":args.threads,"device":args.device,"platform":platform.platform(),"torch":str(torch.__version__),
        "parameters":sum(v.numel() for _,v in params),"trainable":sum(v.numel() for _,v in params if v.requires_grad),
        "onlyNewInitialized":sorted(init.missing_keys),"replay":replay,"teacherDistillation":kd,
        "trainingSeconds":training_seconds,"peakRssMiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/(2**20 if platform.system()=="Darwin" else 1024),
        "int8Bytes":quantized.stat().st_size,"quantizedTensors":quant_count,"torchFp32MaxLogitDelta":error,
        "int8MaxDeltas":{n:float(np.abs(x-y).max()) for n,x,y in zip(outputs,original,compressed)},
        "int8LegacyParity":parity(original,compressed,samples["attention_mask"].astype(bool)),
        "int8DecisionAgreement":{key:float((a.argmax(-1)==b.argmax(-1)).mean())
            for key,a,b in zip(outputs,original,compressed) if key not in ("relation_query","relation_key")},
        "int8WindowMs":{"p50":float(np.median(tempo)),"p95":float(np.percentile(tempo,95))},
        "legacyAfter":evaluate(forward_rows(model,retention,"cpu"),retention),"curve":curves}
    (prefix/"training.json").write_text(json.dumps(report,indent=2)+"\n")


if __name__ == "__main__":
    main()
