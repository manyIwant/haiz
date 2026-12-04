"""Render offline, source-linked views of the frozen proposal experiments."""
import argparse
import gzip
from html import escape
import json
from pathlib import Path

NAMES = {
    "Unified": "冻结 Unified",
    "Window-Split": "分句路由",
    "Expanded": "扩展 R9 + Unified",
    "Candidate-Veto": "逐事项置信门禁",
    "Baseline": "扩展 R9 + Unified",
    "joint": "联合字符序列模型",
    "factorized": "分离字段和事项模型",
    "agreement": "两种模型共同支持",
    "Semi-Markov": "半马尔可夫首选",
    "Local-Edit": "验证器选中的结果",
}
ROLES = {"task": "待办", "requirement": "附加要求", "negation": "否定", "uncertain": "待核对",
         "completed_exemption": "完成豁免", "conditional_exemption": "条件豁免",
         "cancel": "取消", "reschedule": "改期", "defer": "暂缓", "shared_object": "共享对象"}
FIELDS = {"action": "动作", "object": "对象", "condition": "条件", "time": "时间"}


def load(path):
    with gzip.open(path, "rt", encoding="utf-8") as raw:
        return json.load(raw)


def display_frame(frame, raw):
    span = frame.get("span", frame)
    shown = escape(span.get("text", raw[span["s"]:span["e"]]))
    label = escape(ROLES.get(frame["role"], frame["role"]))
    fields = []
    for field in frame["fields"]:
        kind = field["type"]
        if kind in FIELDS and "text" in field:
            fields.append(f"{FIELDS[kind]} {escape(field['text'])}")
    return f"<li><strong>{label}</strong> {shown}" + ("<small>" + " · ".join(fields) + "</small>" if fields else "") + "</li>"


def frame_list(frames, raw):
    items = "".join(display_frame(frame, raw) for frame in frames)
    return f"<ul>{items}</ul>" if items else "<p>无事项结构</p>"


def diagnostic(entry):
    raw = entry["row"]["text"]
    displays = [(name, frame_list(out["frames"], raw)) for name, out in entry["outputs"].items() if name != "Claude"]
    cards = "".join(f"<section><h4>{escape(NAMES.get(name, name))}</h4>{content}</section>" for name, content in displays)
    gold = "".join(f"<li>{escape(item.get('span', item)['text'])}</li>" for item in entry["coverage"]
                   if not (item["baseline"] if "baseline" in item else item["predictors"]["Baseline"]["matched"])) if "coverage" in entry else ""
    missed = f"<section><h4>基线漏掉的金标事项</h4><ul>{gold}</ul></section>" if gold else ""
    if "local" in entry and entry["local"]:
        windows = "".join(f"<section><h4>{escape(part['window']['text'])}</h4>"
                          + frame_list(part["deep"]["frames"], raw) + "</section>" for part in entry["local"])
        extra = f"<h4>局部推理候选</h4><div class=\"compare\">{windows}</div>"
    elif entry.get("scores"):
        numbers = [f"{item['index'] + 1}（{item['logit']:.3f}）" for item in entry["scores"]]
        extra = f"<p>事项编号与置信分数 {'、'.join(numbers)}</p>"
    elif "edits" in entry:
        edit_labels = {"plan": "整段替代", "recover": "从待核对恢复事项", "split": "拆成多个事项",
                       "add": "补充事项", "suppress": "转为人工核对"}
        candidates = "".join(
            f"<li>{edit_labels.get(edit['type'], edit['type'])} · {edit['logit']:.3f}"
            f"{' · 采用' if i == entry['selected'] else ''}</li>"
            for i, edit in enumerate(entry["edits"]) if edit["allowed"])
        extra = f"<h4>可评估编辑</h4><ul>{candidates}</ul>" if candidates else ""
    else:
        extra = ""
    scores = [entry["measures"][name]["value"] for name in entry["outputs"] if name != "Claude"]
    issue = "true" if any(not score["complete"] for score in scores) else "false"
    return (f"<details class=\"example\" data-issue=\"{issue}\"><summary>{escape(raw)}"
            f"<small>{escape(entry['id'])} · {escape(entry['row']['category'])}</small></summary>"
            f"<div class=\"compare\">{missed}{cards}</div>{extra}</details>")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("sources", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    studies = [
        ("clause-window.gz", "分句重推", "对比整句结果与标点窗口中的候选。"),
        ("veto-results.gz", "逐事项置信门禁", "分数越低，模型越倾向保留原文待核对。"),
        ("sequence-results.gz", "字符序列抽取", "比较同时预测事项和字段的模型与分开预测的模型。"),
        ("source-control-results.gz", "来源输入对照", "保留来源作为抽取模型的输入。"),
        ("source-blind-results.gz", "移除来源输入", "候选由原文生成，来源由 Unified 门禁判断。"),
        ("segment-results.gz", "半马尔可夫联合抽取", "对照原段落和联合解码生成的事项。"),
        ("edit-results.gz", "候选择优", "检查编辑分数和实际采用的候选。"),
    ]
    sections = []
    link_list = []
    for archive, label, caption in studies:
        report = load(args.sources / archive)
        suite = report["sets"]["prospective"]
        rows = suite if isinstance(suite, list) else suite["rows"]
        slug = archive.removesuffix(".gz")
        link_list.append(f'<a href="#{slug}">{label}</a>')
        items = "".join(diagnostic(row) for row in rows)
        sections.append(f'<section class="study" id="{slug}"><h2>{label}</h2><p>{caption} · {len(rows)} 条冻结通知</p>{items}</section>')

    html = """<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>HAIZ Unified 事项候选回放</title><style>
:root{color-scheme:light dark;font-family:system-ui,sans-serif;background:Canvas;color:CanvasText}
body{max-width:64rem;margin:auto;padding:1.25rem;line-height:1.65}nav{display:flex;gap:1rem;flex-wrap:wrap}
h1,h2,h4,p{margin:.45rem 0}header{margin-bottom:2rem}.study{margin-bottom:2rem}
details{border-bottom:1px solid color-mix(in srgb,CanvasText 20%,Canvas);padding:.65rem 0}
summary{cursor:pointer}small{display:block;opacity:.78}.compare{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:.75rem;margin-top:.6rem}
.compare section{background:color-mix(in srgb,CanvasText 6%,Canvas);padding:.6rem;border-radius:.35rem;overflow-wrap:anywhere}
ul{margin:.35rem 0;padding-left:1.25rem}input[type=search]{font:inherit;width:min(100%,25rem);padding:.2rem .45rem}
</style></head><body>
<header><a href="./unified-lab.html">返回 Unified Lab</a><h1>事项候选回放</h1>
<p>查看虚构通知的原文、预测事项、证据字段与漏项。所有结果均来自已冻结的云端运行。</p>
<nav aria-label="实验目录">__LINKS__</nav>
<p><label>按通知或类别筛选 <input type="search" id="filter"></label></p>
<label><input type="checkbox" id="failures"> 只显示出现结构错误的通知</label>
<p id="count" role="status"></p></header>
<main>__STUDIES__</main>
<script>
const search = document.getElementById("filter");
const failures = document.getElementById("failures");
const items = [...document.querySelectorAll(".example")];
function filter() {
  const query = search.value.trim().toLowerCase();
  let visible = 0;
  for (const row of items) {
    row.hidden = (query && !row.querySelector("summary").textContent.toLowerCase().includes(query))
      || (failures.checked && row.dataset.issue !== "true");
    if (!row.hidden) visible++;
  }
  document.getElementById("count").textContent = "显示 " + visible + " / " + items.length + " 条结果";
}
search.addEventListener("input", filter);
failures.addEventListener("change", filter);
filter();
</script></body></html>
"""
    args.output.write_text(html.replace("__LINKS__", " ".join(link_list)).replace("__STUDIES__", "".join(sections)),
                           encoding="utf-8")


if __name__ == "__main__":
    main()
