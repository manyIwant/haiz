"""Check whether a teacher can identify obligations without generating field spans."""
import json

PROMPT = """你在阅读校园群通知。请判断正文是否提出任何要学生做的新事项。
有明确待执行的作业、带物、到场或行动，就回答 {"todo":true}。条件成立时才做的明确行动也算。
只有闲聊、已经做过的经历、取消、豁免、暂缓、未核实的传闻或已有事项的改期，回答 {"todo":false}。
同一条中若还有独立的新事项，回答 true。发信人上下文用于理解省略，不能作为独立的新任务证据。只输出 JSON。"""

SCHEMA = {
    "type": "object", "additionalProperties": False, "required": ["todo"],
    "properties": {"todo": {"type": "boolean"}},
}

EXAMPLES = (
    ("台灯底座昨晚拆的时候有个卡扣差点断了。", False),
    ("地理课的签到推到周五，测绘草稿今晚交。", True),
    ("下雨就在连廊摆好签到夹。", True),
    ("听说周五临时要补交答题纸，还没核实。", False),
)


def messages(row):
    prompt = [{"role": "system", "content": PROMPT}]
    for text, value in EXAMPLES:
        prompt.extend([
            {"role": "user", "content": text},
            {"role": "assistant", "content": json.dumps({"todo": value}, separators=(",", ":"))},
        ])
    context = {"正文": row["text"], "来源": row["sender"], "角色": row["senderContext"],
               "历史": [{"id": e["id"], "title": e["title"]} for e in row["events"]]}
    prompt.append({"role": "user", "content": json.dumps(context, ensure_ascii=False, separators=(",", ":"))})
    return prompt


def parse(raw):
    from jsonschema import validate
    value = json.loads(raw)
    validate(value, SCHEMA)
    return value
