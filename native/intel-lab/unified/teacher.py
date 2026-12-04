"""Offline, whole-notice Qwen teacher inference with a pinned MLX snapshot."""
import argparse
import hashlib
from importlib.metadata import version
import json
import os
from pathlib import Path
import platform
import time

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"

ROOT = Path(__file__).resolve().parent
SCHEMA = json.loads((ROOT / "teacher_schema.json").read_text())
SYSTEM = """你是校园通知解析器。理解整条消息，只输出符合下述 JSON Schema 的 JSON，不要 Markdown。
普通通知按独立待办拆分；只服务一项的说明标成附加要求，并用从零起算的 parent 指向主项。
原文未提供的信息不要凭空补。每个 quote 都必须是该通知正文的连续原文。
未定具体时刻时保留原始时间表达。否定、暂缓、豁免、传闻单列，闲聊输出空数组。
target 只填写明确指向的历史候选 ID。发信人身份不明或正文存在疑问时不给目标。所有历史变更仍需人工确认。
Schema: """
EXAMPLES = [
    ("大课间之后交朗读单，封面写班级。", [
        {"role":"task","quote":"大课间之后交朗读单","parent":None,"sharedTime":False,"target":None,
         "fields":[{"type":"time","quote":"大课间之后"},{"type":"action","quote":"交"},{"type":"object","quote":"朗读单"}]},
        {"role":"requirement","quote":"封面写班级","parent":0,"sharedTime":False,"target":None,
         "fields":[{"type":"requirement","quote":"封面写班级"}]},
    ]),
    ("有人说课后展演延期了，还没证实。", [
        {"role":"uncertain","quote":"有人说课后展演延期了，还没证实","parent":None,"sharedTime":False,"target":None,
         "fields":[{"type":"target","quote":"课后展演"},{"type":"negative","quote":"还没证实"}]},
    ]),
    ("你觉得新换的广播铃声好听吗？", []),
]


def sha(file):
    with file.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def messages(row):
    def body(text, now=None, channel=None, source="unknown", sender=None, history=None):
        return json.dumps({"正文":text,"参考时间":now,"群范围":channel,"已核实来源":source,
                           "发信人上下文":sender,"已确认历史事项":history or []},ensure_ascii=False)
    prompt = [{"role":"system","content":SYSTEM+json.dumps(SCHEMA,ensure_ascii=False,separators=(",",":"))}]
    for example, frames in EXAMPLES:
        prompt.extend([{"role":"user","content":body(example)},
                       {"role":"assistant","content":json.dumps({"frames":frames},ensure_ascii=False)}])
    prompt.append({"role":"user","content":body(row["text"],row["now"],row["channel"],
                  row["sender"],row["senderContext"],row["events"])})
    return prompt


def evidence(text, quote, begin=0, end=None):
    end = len(text) if end is None else end
    first = text.find(quote,begin,end)
    if first<0 or text.find(quote,first+1,end)>=0:
        raise ValueError(f"Missing or ambiguous verbatim quote: {quote!r}")
    return {"s":len(text[:first].encode("utf-16-le"))//2,
            "e":len(text[:first+len(quote)].encode("utf-16-le"))//2,"text":quote}


def parse(raw, row):
    from jsonschema import validate

    data = json.loads(raw)
    validate(data, SCHEMA)
    text = row["text"]
    ids = {e["id"] for e in row["events"] if e["group"]==row["channel"] and e["status"]=="active"}
    frames = []
    for i,item in enumerate(data["frames"]):
        span = evidence(text,item["quote"])
        # A matched outer quote is unique. Inner quotes are grounded in its window.
        a = text.index(item["quote"])
        b = a + len(item["quote"])
        parent = item["parent"]
        if parent is not None and (parent >= i or frames[parent]["role"]!="task"):
            raise ValueError("Invalid or forward task parent")
        if item["sharedTime"] and (parent is None or item["role"]!="task"):
            raise ValueError("Shared time requires an earlier parent task")
        fields = [{**evidence(text,f["quote"],a,b), "type":f["type"],"confidence":1} for f in item["fields"]]
        result = {"role":item["role"],"span":span,"fields":fields,"parent":parent,"sharedTime":item["sharedTime"],"confidence":1}
        if item["role"] in ("cancel","reschedule"):
            target = item["target"]
            # The shared scorer's source policy runs again in the JS adapter. No lifecycle mutations.
            allowed = target in ids and row["sender"]=="official"
            result["change"] = {"state":"review" if allowed else "blocked","candidates":[target] if allowed else [],
                                "reason":"Qwen 候选，需原文与来源检查"}
        elif item["target"] is not None:
            raise ValueError("Only change frames may carry a history target")
        frames.append(result)
    return {"name":"Qwen3-4B","frames":frames,"starts":[f["span"]["s"] for f in frames[1:]],"ms":0}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("scenarios", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--smoke", action="store_true", help="Validate a prompt and golden examples without invoking MLX")
    args = parser.parse_args()
    expected = "98e562ddec2e1fea2d8f6ba6b497c3ef9b10cb4ab78024dea630b416732f768f"
    if sha(args.scenarios)!=expected:
        parser.error("Unified evaluation input has a different fingerprint")
    rows=[json.loads(x) for x in args.scenarios.read_text().splitlines()]
    if args.smoke:
        for text,frames in EXAMPLES:
            parse(json.dumps({"frames":frames}),{"events":[],"text":text,"channel":"","sender":"unknown"})
        prompt = json.dumps(messages(rows[0]),ensure_ascii=False)
        assert all(key not in prompt for key in ('contextSubject','"target":"event-', '"frames":'+json.dumps(rows[0]["frames"])))
        print("Schema, example evidence and prompt inputs validated. No model inference.")
        return
    if platform.system()!="Darwin" or platform.machine()!="arm64":
        parser.error("This official MLX checkpoint recipe needs an Apple Silicon Mac")
    from mlx_lm import generate, load
    from mlx_lm.sample_utils import make_sampler

    weights = args.model.resolve()
    shards = sorted(weights.glob("*.safetensors"))
    if not shards or not (weights/"tokenizer.json").is_file() or not (weights/"config.json").is_file():
        parser.error("Pass a complete downloaded official Qwen MLX checkpoint directory")
    files = {f.name:sha(f) for f in sorted(weights.iterdir()) if f.is_file() and f.suffix in {".safetensors",".json",".txt"}}
    model, tokenizer = load(str(weights))
    sampler=make_sampler(temp=0)
    predictions={}
    for row in rows:
        prompt = tokenizer.apply_chat_template(messages(row),tokenize=False,add_generation_prompt=True,enable_thinking=False)
        start = time.perf_counter()
        raw = generate(model,tokenizer,prompt=prompt,max_tokens=1500,sampler=sampler)
        ms = (time.perf_counter()-start)*1000
        try:
            parsed = parse(raw,row)
            parsed["ms"]=ms
            error=None
        except (ValueError,KeyError) as exc:
            parsed,error=None,str(exc)
        except Exception as exc:
            from jsonschema import ValidationError
            if not isinstance(exc,ValidationError):
                raise
            parsed,error=None,exc.message
        predictions[row["id"]]=dict(raw=raw,parsed=parsed,error=error,ms=ms)
    args.output.write_text(json.dumps({
        "model":"Qwen3-4B","variant":"Qwen3-4B-MLX-6bit","files":files,
        "dataSha256":expected,"schemaSha256":sha(ROOT/"teacher_schema.json"),
        "promptScriptSha256":sha(Path(__file__)), "packages":{n:version(n) for n in ("mlx","mlx-lm","jsonschema")},
        "predictions":predictions},ensure_ascii=False)+"\n")

if __name__=="__main__":
    main()
