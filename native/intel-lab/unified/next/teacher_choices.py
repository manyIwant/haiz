"""Constrain a teacher to real locally decoded graphs, with an explicit keep-baseline option."""
from hashlib import sha256
import gzip
import json

PROMPT = """你是校园消息解析的复核员。只返回 JSON {"choice":编号}。
逐项检查正文、已确认的发信人和历史。每个真正需要行动的事项要保留一次，闲聊、传闻、豁免、取消不能当成新增待办。
明确的条件待办仍是事项，要求应附在对应事项上。单独列出的新行动不能漏掉。应保留原文中出现的时间归属。
比较给出的候选，选择最贴合原文的一项。如果其它候选并不明确更好，选择编号 0，保留原解析。不要补写任务。"""

ROLE = {
    "task": "新增事项", "requirement": "附加要求", "shared_object": "共享对象",
    "conditional_exemption": "条件豁免", "completed_exemption": "已完成者豁免",
    "negation": "否定", "uncertain": "待确认", "defer": "暂缓",
    "cancel": "取消", "reschedule": "改期",
}


def frames(output):
    return [[ROLE.get(f["role"],f["role"]),f["span"]["text"],f.get("parent"),
             f.get("time",{}).get("evidence",{}).get("text")] for f in output["frames"]]


def shortlist(entry):
    result = []
    seen = set()
    for index, plan in enumerate(entry["candidates"]):
        view = frames(plan["output"])
        fingerprint = json.dumps(view,ensure_ascii=False,separators=(",",":"))
        if fingerprint in seen:
            continue
        seen.add(fingerprint)
        result.append((index,view))
        if len(result)==4:
            break
    return result


def attach(rows, source, hash):
    with gzip.open(source,"rt") as stream:
        archive=json.load(stream)
    if archive["dataSha256"]!=hash:
        raise ValueError("Candidate archive data fingerprint differs")
    entries={r["id"]:r for r in archive["rows"]}
    for row in rows:
        entry=entries[row["id"]]
        if entry["text"]!=row["text"]:
            raise ValueError(f"Candidate and teacher input differ for {row['id']}")
        row["teacherChoices"]=shortlist(entry)


def sample(archive):
    categories={}
    for entry in archive["rows"]:
        if len(shortlist(entry)) < 2:
            continue
        label=entry["category"]
        categories.setdefault(label,[]).append(entry["id"])
    return sorted(id for ids in categories.values() for id in sorted(
        ids,key=lambda id:sha256(("teacher-choices-v1:"+id).encode()).digest())[:3])


def schema(row):
    return {"type":"object","additionalProperties":False,"required":["choice"],
            "properties":{"choice":{"type":"integer","enum":list(range(len(row["teacherChoices"])))}}}


def messages(row):
    prompt={"正文":row["text"],"发信人":row["senderContext"],
            "历史":[{"id":e["id"],"事项":e["title"]} for e in row.get("events",[])],
            "字段顺序":["角色","原文","所属事项序号","时间证据"],
            "候选":{str(i):items for i,(_,items) in enumerate(row["teacherChoices"])}}
    return [{"role":"system","content":PROMPT},
            {"role":"user","content":json.dumps(prompt,ensure_ascii=False,separators=(",",":"))}]


def parse(raw,row):
    from jsonschema import validate
    value=json.loads(raw)
    validate(value,schema(row))
    return value
