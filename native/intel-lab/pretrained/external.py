"""Run the same synthetic notices against downloaded, local, frozen weights."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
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


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def rows_of(path):
    return [json.loads(line) for line in path.read_text().splitlines() if line]


def gliner(path, device):
    from gliner2 import GLiNER2

    model = GLiNER2.from_pretrained(str(path), local_files_only=True).to(device)
    model.eval()
    return lambda row: model.extract_entities(
        row["text"], FIELDS, include_confidence=True, include_spans=True, threshold=0.5,
    )


def erlangshen(path, device):
    import torch
    from transformers import AutoModelForSequenceClassification, AutoTokenizer

    tokenizer = AutoTokenizer.from_pretrained(path, local_files_only=True, trust_remote_code=False)
    model = AutoModelForSequenceClassification.from_pretrained(
        path, local_files_only=True, trust_remote_code=False,
    ).to(device).eval()
    if model.config.id2label != {0: "CONTRADICTION", 1: "NEUTRAL", 2: "ENTAILMENT"}:
        raise ValueError("Unexpected label mapping in the published Erlangshen checkpoint")
    probes = {}
    for line in Path(__file__).with_name("nli-probes.tsv").read_text().splitlines():
        test_id, gold, hypothesis = line.split("\t", 2)
        probes.setdefault(test_id, []).append((gold, hypothesis))

    def run(row):
        results = []
        for gold, hypothesis in probes[row["id"].split("/", 1)[0]]:
            inputs = tokenizer(row["text"], hypothesis, truncation=False, return_tensors="pt").to(device)
            with torch.inference_mode():
                probabilities = model(**inputs).logits[0].softmax(dim=-1).tolist()
            labels = {model.config.id2label[i]: probability for i, probability in enumerate(probabilities)}
            results.append({"hypothesis": hypothesis, "gold": gold, "actual": max(labels, key=labels.get),
                            "probabilities": labels})
        return {"hypotheses": results}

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
    args = parser.parse_args()
    path = args.weights.resolve()
    tensors = sorted(p for p in path.rglob("*") if p.is_file() and p.suffix in {".safetensors", ".bin"})
    if not tensors:
        parser.error(f"No local checkpoint files in {path}")
    files = {p.relative_to(path).as_posix(): sha256(p) for p in tensors}
    if args.model == "gliner":
        run = gliner(path, args.device)
    elif args.model == "erlangshen":
        run = erlangshen(path, args.device)
    elif args.model == "qwen-mlx":
        run = qwen(path)
    else:
        run = xing(args.port)
    predictions = {}
    for row in rows_of(args.diagnostic):
        start = time.perf_counter()
        value = run(row)
        predictions[row["id"]] = {"ms": (time.perf_counter() - start) * 1e3, "output": value}
    args.output.write_text(json.dumps({"model": args.model, "weight_sha256": files,
        "data_sha256": sha256(args.diagnostic), "predictions": predictions}, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
