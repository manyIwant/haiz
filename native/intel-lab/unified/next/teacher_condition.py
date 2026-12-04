"""Test task-condition extraction while leaving all other generation out of the prompt."""
from hashlib import sha256
import json

MAX_TOKENS=160
PROMPT="""判断校园群通知中是否有明确的条件待办。只输出 {"items":[{"condition":"原文条件","execution":"所附动作原文"}]}。
只做这一项。如果只有时间安排、已经完成的事、暂缓、不执行、豁免或未经确认的传闻，返回 {"items":[]}。
condition 必须逐字复制通知中的条件子句，保留其如果、只有、才、就、的话等连词，截止于行动开始之前。
execution 必须逐字复制该条件触发的独立行动，用最短能指明动作和对象的片段。没有操作不能编造。
例如「只有接头锁牢了才按红键」应输出 {"items":[{"condition":"只有接头锁牢了才","execution":"按红键"}]}。
例如「周一第一节下课交书袋」应输出 {"items":[]}。不要输出解释。"""


def schema(row):
    return {"type":"object","additionalProperties":False,"required":["items"],"properties":{"items":{
        "type":"array","maxItems":6,"items":{"type":"object","additionalProperties":False,
        "required":["condition","execution"],"properties":{
            k:{"type":"string","minLength":2,"maxLength":160} for k in ("condition","execution")}}}}}


def messages(row):
    value={"正文":row["text"],"来源":row["sender"],"发信人":row["senderContext"]}
    return [{"role":"system","content":PROMPT},
            {"role":"user","content":json.dumps(value,ensure_ascii=False,separators=(",",":"))}]


def parse(raw,row):
    from jsonschema import validate
    value=json.loads(raw)
    validate(value,schema(row))
    result=[]
    text=row["text"]
    for item in value["items"]:
        spans=[]
        for kind in ("condition","execution"):
            quote=item[kind]
            start=text.find(quote)
            if start<0 or text.find(quote,start+1)>=0:
                raise ValueError(f"Missing or ambiguous {kind} evidence")
            first=len(text[:start].encode("utf-16-le"))//2
            last=first+len(quote.encode("utf-16-le"))//2
            spans.append({"s":first,"e":last,"text":quote})
        a,b=spans
        if max(a["s"],b["s"])<min(a["e"],b["e"]):
            raise ValueError("Condition and execution intersect")
        result.append({"condition":a,"execution":b})
    return {"items":result}


def sample(rows):
    groups={}
    for row in rows:
        groups.setdefault(row["category"],[]).append(row["id"])
    return sorted(id for name,ids in groups.items() for id in sorted(ids,key=lambda id:
        sha256(("teacher-condition-v1:"+id).encode()).digest())[:14 if name=="条件" else 1])
