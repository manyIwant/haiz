"""Transport ablation. Preserve item roles, references and evidence in a smaller schema."""
import json

from teacher import EXAMPLES, SCHEMA

ROLES = SCHEMA["properties"]["frames"]["items"]["properties"]["role"]["enum"]
TYPES = SCHEMA["properties"]["frames"]["items"]["properties"]["fields"]["items"]["properties"]["type"]["enum"]
FIELDS = {k:{"type":"string","minLength":1} for k in TYPES}
COMPACT = {"type":"object","required":["items"],"additionalProperties":False,"properties":{
    "items":{"type":"array","items":{"type":"object","required":["role","text"],"additionalProperties":False,
        "properties":{"role":{"enum":ROLES},"text":{"type":"string","minLength":1},
        "owner":{"type":"integer","minimum":0},"timeFrom":{"type":"integer","minimum":0},"targetId":{"type":"string"},
        **FIELDS}}}}}

PROMPT = """解析校园消息，输出 JSON {"items":[...]}。items 列出所有独立任务及相关否定、豁免、条件、附加要求、待定和历史变更。
先判断是真实的未来安排还是回顾闲聊，闲聊返回 {"items":[]}。普通作业用 task。否定、暂缓、豁免、传闻不是新增任务。
每个对象有 role 和 text。text 和所有字段值都必须逐字引用通知正文。没有就省略字段，不能引用输入的参考时间。
多项动作分别列 task。只有附加要求或共享对象用 owner 指向前面的任务下标（从零开始）。只有正文明确共用而这个任务未写时间时，用 timeFrom 指向前一个任务。仅已核实来源变更可给 targetId，取自历史 ID。原文无小时就保留相对时间。
字段 action 动作、object 对象、time 时间、location 地点、condition 执行条件、audience 人群、requirement 附加要求、negative 否定、exemption 豁免、target 变更对象。JSON 之外不输出文字。"""


def encode(frame):
    item={"role":frame["role"],"text":frame["quote"]}
    for f in frame["fields"]:
        item.setdefault(f["type"],f["quote"])
    if frame["sharedTime"]:
        item["timeFrom"]=frame["parent"]
    elif frame["parent"] is not None:
        item["owner"]=frame["parent"]
    if frame["target"] is not None:
        item["targetId"]=frame["target"]
    return item


def messages(row):
    prompt=[{"role":"system","content":PROMPT}]
    for text, frames in EXAMPLES:
        prompt.append({"role":"user","content":text})
        prompt.append({"role":"assistant","content":json.dumps({"items":[encode(f) for f in frames]},ensure_ascii=False,separators=(",",":"))})
    context={"正文":row["text"],"来源":row["sender"],"角色":row["senderContext"],
             "历史":[{"id":e["id"],"title":e["title"]} for e in row["events"]]}
    prompt.append({"role":"user","content":json.dumps(context,ensure_ascii=False,separators=(",",":"))})
    return prompt


def normalize(raw):
    from jsonschema import validate
    parsed=json.loads(raw)
    validate(parsed,COMPACT)
    frames=[]
    for item in parsed["items"]:
        if "owner" in item and "timeFrom" in item and item["owner"]!=item["timeFrom"]:
            raise ValueError("Conflicting task owner and time reference")
        frames.append({"role":item["role"],"quote":item["text"],"parent":item.get("timeFrom",item.get("owner")),
                       "sharedTime":"timeFrom" in item,"target":item.get("targetId"),
                       "fields":[{"type":kind,"quote":item[kind]} for kind in TYPES if kind in item]})
    return json.dumps({"frames":frames},ensure_ascii=False)
