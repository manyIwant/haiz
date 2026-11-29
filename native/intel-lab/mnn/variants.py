# Round 2 experiment. Inputs: test.json (141 no-context test-split samples: id, text, irr, items[kind,key]) and prompts-test.jsonl (bench/dump-prompts.mjs).
# Run: python3 variants.py <model dir> test.json prompts-test.jsonl out.json [V0,V1,V2]; then python3 score.py out.json score.json
"""Pocket-0.3B / Qwen3-0.6B: why empty answers, and does a simpler task help? Runs 3 prompt variants."""
import sys, json, time, re, MNN.llm as llm
model, tests, prompts, out = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
only = sys.argv[5].split(",") if len(sys.argv) > 5 else ["V0", "V1", "V2"]
T = json.load(open(tests)); P = {json.loads(l)["id"]: json.loads(l) for l in open(prompts)}
m = llm.create(model + "/config.json")
m.set_config({"thread_num": 4, "max_new_tokens": 200, "use_mmap": True, "tmp_path": "/tmp", "sampler_type": "greedy"})
m.load()
qwen3 = "qwen3-0.6b" in model.lower() or model.rstrip("/").endswith("qwen3")
nt = "\n/no_think" if qwen3 else ""
V1 = """从校园通知里找出学生要做的事，每件事一行，格式：类型|事项|时间原文
类型只能是：作业、考试、活动、截止、带、通知。原文没有时间就写 无。
如果消息不需要学生做任何事，只输出：无

通知：明天带计算器，周三数学测验
带|计算器|明天
考试|数学测验|周三

通知：好的收到
无

通知：{t}"""
V2 = """判断这条校园群消息是否要求学生去做某件事（交作业、考试、参加活动、带东西、按时到场等）。只回答 是 或 否。

消息：今晚把英语作文交给课代表
是
消息：哈哈哈笑死
否
消息：{t}"""
KIND = {"作业": "homework", "考试": "exam", "活动": "event", "截止": "deadline", "带": "bring", "通知": "notice"}
def run(prompt):
    m.reset(); t = time.time(); r = m.response(prompt + nt); return str(r), (time.time() - t) * 1000
res = []
for s in T:
    row = {"id": s["id"]}
    if "V0" in only:
        p = P[s["id"]]; r, ms = run(p["system"] + "\n\n" + p["user"].replace(" /no_think", "")); row["V0"] = {"out": r[:400], "ms": ms}
    if "V1" in only:
        r, ms = run(V1.format(t=s["text"])); row["V1"] = {"out": r[:400], "ms": ms}
    if "V2" in only:
        r, ms = run(V2.format(t=s["text"])); row["V2"] = {"out": r[:60], "ms": ms}
    res.append(row); print(json.dumps(row, ensure_ascii=False)[:300], flush=True)
json.dump(res, open(out, "w"), ensure_ascii=False, indent=1)
