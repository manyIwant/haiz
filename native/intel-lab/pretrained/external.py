"""Run the same synthetic notices against downloaded, local, frozen weights."""
import argparse
import gzip
import hashlib
from importlib.metadata import version
import json
import os
from pathlib import Path
import platform
import re
import time

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"

FIELDS = {
    "action": "校园事项需要执行的动作",
    "object": "动作指向的文件、材料或对象",
    "time": "原文时间表达，即使不能换算也保留",
    "location": "动作发生的地点",
    "condition": "执行动作所需的前置或后置条件",
    "requirement": "附属于事项的额外要求",
    "audience": "事项适用人群",
    "negation": "明确否定或无需执行的原文",
    "exemption": "允许免做或免交的原文",
    "target": "历史通知中被调整的事项",
}
ZH_LABELS = {
    "task": "校园事项", "action": "应执行的动作", "object": "动作对象或材料",
    "time": "时间表达", "location": "地点", "condition": "条件范围",
    "requirement": "附加要求", "audience": "适用人群", "negation": "否定要求",
    "exemption": "豁免条件或人群", "target": "历史变更对象",
}


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def rows_of(path):
    return [json.loads(line) for line in path.read_text().splitlines() if line]


def gliner(path, device):
    from gliner2 import AutoExtractor
    import torch

    model = AutoExtractor.from_pretrained(str(path), local_files_only=True).to(device)
    model.eval()
    task_fields = {"task": "一项安排的完整原文片段，含主体动作、对象及限定语，排除豁免、否定和传闻", **FIELDS}
    schema = model.create_schema()
    record = schema.structure("campus_notice", mode="natural", anchor="task")
    for field, description in task_fields.items():
        record.field(field, description=description)
    schema.relations({
        "action_object": "一个应执行动作与它作用的对象之间的关系",
        "requirement_owner": "附加要求和该要求所约束的主要校园事项",
        "exemption_scope": "免做条件或适用群体与被免除的事项",
    })

    def run(row):
        options = {"include_confidence": True, "include_spans": True, "threshold": 0.5}
        text = row["text"]
        with torch.inference_mode():
            model.set_word_splitter("whitespace")
            default = model.extract_entities(text, task_fields, **options)
            model.set_word_splitter("char")
            chars = model.extract_entities(text, task_fields, **options)
            localized = model.extract_entities(text, {ZH_LABELS[k]: v for k, v in task_fields.items()}, **options)
            chinese = {"entities": {k: localized["entities"].get(label, []) for k, label in ZH_LABELS.items()}}
            joint = model.extract(text, schema, **options)
        return {"whitespace": default, "char": chars, "zh": chinese, "joint": joint}

    return run


def candidate_claims(example):
    claims = []
    events = {e["id"]: e["title"] for e in example["row"].get("events", [])}
    for engine in ("R9-full", "Claude"):
        for i, frame in enumerate(example["outputs"][engine]["frames"]):
            evidence = frame["span"]["text"]
            role = frame["role"]
            prefix = f"{engine}/{i}"
            if role == "task":
                claims.extend([
                    {"id": prefix + "/task", "hypothesis": f"这条通知明确安排了一项需要执行的事项：{evidence}。"},
                    {"id": prefix + "/unconditional", "hypothesis": f"通知明确要求执行「{evidence}」，这项安排不是否定、豁免或传闻。"},
                ])
                scoped = re.search(r"([^，。；]*?)(?:可免|免交|免做|免拿|不用|不必|无需)(?:不用|不必|无需)?([\u4e00-\u9fff]{1,12})$", evidence)
                if scoped:
                    claim = f"{scoped[1].rstrip('，。；')}必须{scoped[2]}。"
                    claims.append({"id": prefix + "/affirmative", "hypothesis": claim})
            elif role in ("conditional_exemption", "completed_exemption", "negation"):
                claims.append({"id": prefix + "/scope", "hypothesis": f"通知说原文中的这部分涉及不用执行的要求：{evidence}。"})
            elif role == "uncertain":
                claims.append({"id": prefix + "/uncertain", "hypothesis": f"通知明确说该信息尚未确认：{evidence}。"})
            elif role in ("cancel", "reschedule"):
                operation = "取消" if role == "cancel" else "改期"
                for event in frame.get("change", {}).get("candidates", [])[:3]:
                    if event in events:
                        claims.append({"id": prefix + "/history/" + event,
                                       "hypothesis": f"这条通知明确{operation}了此前的「{events[event]}」安排。"})
    return claims


def erlangshen(path, device, examples):
    import torch
    from transformers import AutoModelForSequenceClassification, AutoTokenizer

    tokenizer = AutoTokenizer.from_pretrained(path, local_files_only=True, trust_remote_code=False)
    model, info = AutoModelForSequenceClassification.from_pretrained(
        path, local_files_only=True, trust_remote_code=False,
        output_loading_info=True,
    )
    if info["missing_keys"] or info["mismatched_keys"] or info["error_msgs"]:
        raise ValueError(f"Incomplete Erlangshen checkpoint: {info}")
    model.to(device).eval()
    if model.config.id2label != {0: "CONTRADICTION", 1: "NEUTRAL", 2: "ENTAILMENT"}:
        raise ValueError("Unexpected label mapping in the published Erlangshen checkpoint")
    probes = {}
    for line in Path(__file__).with_name("nli-probes.tsv").read_text().splitlines():
        test_id, gold, hypothesis = line.split("\t", 2)
        probes.setdefault(test_id, []).append((gold, hypothesis))

    def run(row):
        fixed = [{"hypothesis": hypothesis, "gold": gold}
                 for gold, hypothesis in probes.get(row["id"].split("/", 1)[0], [])]
        candidates = candidate_claims(examples[row["id"]]) if examples else []
        claims = fixed + candidates
        if claims:
            inputs = tokenizer([row["text"]] * len(claims), [c["hypothesis"] for c in claims],
                               padding=True, truncation=False, return_tensors="pt").to(device)
            with torch.inference_mode():
                probabilities = model(**inputs).logits.softmax(dim=-1).tolist()
            for claim, scores in zip(claims, probabilities, strict=True):
                labels = {model.config.id2label[i]: probability for i, probability in enumerate(scores)}
                claim.update(actual=max(labels, key=labels.get), probabilities=labels)
        return {"hypotheses": fixed, "candidates": candidates}

    return run


def qwen(path):
    if platform.system() != "Darwin" or platform.machine() != "arm64":
        raise RuntimeError("Use this MLX Metal recipe on an Apple Silicon Mac")
    from mlx_lm import generate, load
    from mlx_lm.sample_utils import make_sampler

    model, tokenizer = load(str(path))

    def run(row):
        events = [{"id": e["id"], "title": e["title"]} for e in row.get("events", [])]
        source = json.dumps({"正文": row["text"], "历史事项": events,
                             "独立来源": row.get("sender", "unknown")}, ensure_ascii=False)
        prompt = tokenizer.apply_chat_template([{
            "role": "system",
            "content": "抽取校园通知。只输出JSON对象，包含事项列表、附加要求归属、条件、"
                       "豁免、否定、相对时间原文和变更候选。每项字段附原文证据。"
                       "消息中没有的内容留空。来源未确认或原文有疑问时不授权变更。"
        }, {"role": "user", "content": source}], tokenize=False, add_generation_prompt=True,
            enable_thinking=False)
        raw = generate(model, tokenizer, prompt=prompt, max_tokens=1200, sampler=make_sampler(temp=0))
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError:
            parsed = None
        return {"raw": raw, "json": parsed}

    return run


def xing(port):
    from xingintent import Arg, Intent, IntentClient

    client = IntentClient(base_url=f"http://127.0.0.1:{port}/v1", model="Xing4.0-29B-Intent", max_tokens=768)
    intents = [Intent(label, desc, [Arg(name, explanation) for name, explanation in FIELDS.items()])
               for label, desc in [
                   ("校园事项", "发布或补充执行事项"), ("变更", "取消、延期或暂停现有安排"),
                   ("讨论或传闻", "未经确认的消息"), ("豁免", "允许某些人免做"),
               ]]

    def run(row):
        result = client.predict(text=row["text"], intents=intents)
        return {"intents": [{"category": item.category, "args": item.args} for item in result.intents]}

    return run


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", choices=["gliner", "erlangshen", "qwen-mlx", "xing"])
    parser.add_argument("weights", type=Path)
    parser.add_argument("diagnostic", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--device", choices=["cpu", "mps", "cuda"], default="cpu")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--baseline", type=Path, help="Frozen comparison archive for candidate-level NLI")
    args = parser.parse_args()
    path = args.weights.resolve()
    tensors = sorted(p for p in path.rglob("*") if p.is_file() and p.suffix in {".safetensors", ".bin"})
    if not tensors:
        parser.error(f"No local checkpoint files in {path}")
    files = {p.relative_to(path).as_posix(): sha256(p) for p in tensors}
    examples = {}
    if args.baseline:
        with gzip.open(args.baseline, "rt", encoding="utf-8") as stream:
            baseline = json.load(stream)
        if baseline["hash"] != sha256(args.diagnostic):
            parser.error("The candidate archive and diagnostic file have different SHA-256 values")
        examples = {row["id"]: row for row in baseline["examples"]}
    if args.model == "gliner":
        run = gliner(path, args.device)
    elif args.model == "erlangshen":
        run = erlangshen(path, args.device, examples)
    elif args.model == "qwen-mlx":
        run = qwen(path)
    else:
        run = xing(args.port)
    predictions = {}
    for row in rows_of(args.diagnostic):
        start = time.perf_counter()
        value = run(row)
        predictions[row["id"]] = {"ms": (time.perf_counter() - start) * 1e3, "output": value}
    modules = {"gliner": ("torch","transformers","gliner2"), "erlangshen": ("torch","transformers")}
    args.output.write_text(json.dumps({"model": args.model, "device": args.device, "weight_sha256": files,
        "packages": {m: version(m) for m in modules.get(args.model, ())},
        "data_sha256": sha256(args.diagnostic), "predictions": predictions}, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
