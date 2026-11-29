"""Run an MNN LLM (taobao-mnn exports) over prompts.jsonl, write outputs.jsonl with timings.
Usage: python mnn_run.py <model_dir_with_config.json> prompts.jsonl outputs.jsonl [threads]"""
import json, sys, time, resource, os
import MNN.llm as llm

model_dir, src, dst = sys.argv[1], sys.argv[2], sys.argv[3]
threads = int(sys.argv[4]) if len(sys.argv) > 4 else 4
cfg = os.path.join(model_dir, "config.json")
t0 = time.time()
m = llm.create(cfg)
m.set_config({"thread_num": threads, "max_new_tokens": 320, "use_mmap": True, "tmp_path": "/tmp", "sampler_type": "greedy"})
m.load()
load_ms = (time.time() - t0) * 1000
rss_after_load = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
print(f"[mnn] {model_dir} loaded in {load_ms:.0f} ms, peak RSS {rss_after_load:.0f} MB", flush=True)
n = 0
with open(src) as f, open(dst, "w") as out:
    for line in f:
        p = json.loads(line)
        m.reset()
        t1 = time.time()
        try:
            res = m.response([("system", p["system"]), ("user", p["user"])])
        except Exception as e:  # older bindings take a single string
            res = m.response(p["system"] + "\n\n" + p["user"])
        ms = (time.time() - t1) * 1000
        toks = None
        try:
            ctx = m.context
            toks = ctx.gen_seq_len
        except Exception:
            pass
        out.write(json.dumps({"id": p["id"], "text": res if isinstance(res, str) else str(res), "ms": ms, "tokens": toks}, ensure_ascii=False) + "\n")
        out.flush()
        n += 1
        if n <= 2:
            print(f"[mnn] sample {p['id']} {ms:.0f} ms: {str(res)[:300]}", flush=True)
peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
print(json.dumps({"runner": "mnn", "model": model_dir, "loadMs": round(load_ms), "rssAfterLoadMB": round(rss_after_load), "rssPeakMB": round(peak), "n": n}), flush=True)
