"""Run a verified official GGUF through localhost llama.cpp with the frozen HAIZ prompt."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from pathlib import Path
import subprocess
from secrets import token_urlsafe
from tempfile import NamedTemporaryFile
import sys
import time
import urllib.error
import urllib.request

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from teacher import SCHEMA, messages, parse, sha

MODELS = json.loads((HERE / "weights.json").read_text())
FROZEN = {
    "f03b3bc512b04a5380ea4e32fd92fdc9ac83a63edfa43493c4c497b2b2eee28e",
    "98e562ddec2e1fea2d8f6ba6b497c3ef9b10cb4ab78024dea630b416732f768f",
}
INDEPENDENT = "ecf1af1d13d03de17e9895fd0d2479cacfbc956d207dc4484efbc54c31385583"
SCOPE_PROSPECTIVE = "05a8f42204a8c663589ad697fbd68805be7088199ad47cd70d153422819322c3"


def request(port, method, key, payload=None):
    url = f"http://127.0.0.1:{port}{method}"
    data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode()
    headers = {"Authorization":"Bearer "+key}
    if data:
        headers["Content-Type"]="application/json"
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(urllib.request.Request(url, data, headers), timeout=800) as response:
        return json.load(response)


def peak_kib(pid):
    try:
        for line in Path(f"/proc/{pid}/status").read_text().splitlines():
            if line.startswith("VmHWM:"):
                return int(line.split()[1])
    except FileNotFoundError:
        pass
    return None


def infer(port, key, row, compact, triage, adapter):
    from jsonschema import ValidationError

    start = time.perf_counter()
    result = request(port, "/v1/chat/completions", key, {
        "model":"HAIZ-teacher",
        "messages":adapter.messages(row) if adapter else triage.messages(row) if triage else compact.messages(row) if compact else messages(row),
        "chat_template_kwargs":{"enable_thinking":False},
        "temperature":0,
        "seed":42,
        "max_tokens":24 if triage else getattr(adapter,"MAX_TOKENS",24) if adapter else 1400,
        "response_format":{"type":"json_schema","json_schema":{"name":"HAIZ","strict":True,
                           "schema":adapter.schema(row) if adapter else triage.SCHEMA if triage else compact.COMPACT if compact else SCHEMA}},
    })
    elapsed = (time.perf_counter() - start) * 1000
    choice = result["choices"][0]
    raw = choice["message"].get("content") or ""
    try:
        canonical = compact.normalize(raw) if compact else raw
        decoded = adapter.parse(canonical,row) if adapter else triage.parse(canonical) if triage else parse(canonical, row)
        decoded["ms"] = elapsed
        error = None
    except (ValueError, KeyError, ValidationError) as exc:
        decoded, error = None, str(exc)
    return {"raw":raw, "parsed":decoded, "error":error, "ms":elapsed,
            "canonical":canonical if compact and decoded else None,
            "finishReason":choice.get("finish_reason"), "usage":result.get("usage")}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("model", choices=MODELS)
    cli.add_argument("gguf", type=Path)
    cli.add_argument("cases", type=Path)
    cli.add_argument("result", type=Path)
    cli.add_argument("--server", required=True, type=Path)
    cli.add_argument("--port", type=int, default=19421)
    cli.add_argument("--threads", type=int, default=2)
    cli.add_argument("--gpu-layers", type=int, default=0)
    cli.add_argument("--parallel", type=int, choices=[1,2,4,8], default=4)
    cli.add_argument("--no-repack", action="store_true", help="Lower peak RAM when running the larger teacher")
    cli.add_argument("--resume", action="store_true", help="Resume after validating the partial run manifest")
    cli.add_argument("--only", nargs="+", help="Run designated regression IDs separately")
    cli.add_argument("--input-single", action="store_true", help="Run one fictional input for a live Lab comparison")
    mode=cli.add_mutually_exclusive_group()
    mode.add_argument("--compact", action="store_true", help="Compact transport ablation on development cases")
    mode.add_argument("--triage", action="store_true", help="Score disposition only, without task spans")
    mode.add_argument("--choices", type=Path, help="Choose between existing plans from a frozen local prediction archive")
    mode.add_argument("--conditions", action="store_true", help="Generate just the exact condition and its action evidence")
    args = cli.parse_args()
    compact=triage=choices=adapter=None
    if args.compact or args.triage or args.choices or args.conditions:
        sys.path.insert(0,str(HERE.parent/"next"))
    if args.compact:
        import compact
    if args.triage:
        import triage
    if args.choices:
        import teacher_choices as choices
        adapter=choices
    if args.conditions:
        import teacher_condition as adapter

    spec = MODELS[args.model]
    if not args.gguf.is_file() or args.gguf.stat().st_size != spec["bytes"] or sha(args.gguf) != spec["sha256"]:
        cli.error("Official GGUF size or SHA-256 verification failed")
    fingerprint = sha(args.cases)
    if (fingerprint not in FROZEN and fingerprint!=INDEPENDENT and
        not (args.conditions and fingerprint==SCOPE_PROSPECTIVE) and not args.input_single):
        cli.error("The input is outside the frozen evaluation sets")
    rows = [json.loads(line) for line in args.cases.read_text().splitlines()]
    if args.input_single:
        if len(rows)!=1 or not rows[0].get("fictional") or not 1<=len(rows[0]["text"])<=4000:
            cli.error("Live Lab accepts exactly one explicitly fictional notification")
        rows[0] = {key:rows[0][key] for key in ("id","text","now","channel","sender","senderContext","events")}
    if args.only:
        rows = [row for row in rows if row["id"] in args.only]
        if {row["id"] for row in rows}!=set(args.only):
            cli.error("A selected diagnostic ID was not found")
    if choices:
        if args.input_single:
            cli.error("Candidate selection uses frozen inference only")
        choices.attach(rows,args.choices,fingerprint)
    runtime = subprocess.check_output([args.server, "--version"], stderr=subprocess.STDOUT, text=True).strip()
    command = [str(args.server.resolve()), "--model", str(args.gguf.resolve()),
               "--host", "127.0.0.1", "--port", str(args.port), "--alias", "HAIZ-teacher",
               "--ctx-size", str(max(4096,args.parallel*2048)), "--parallel", str(args.parallel), "--kv-unified",
               "--threads", str(args.threads), "--threads-batch", str(args.threads), "--offline",
               "--n-gpu-layers", str(args.gpu_layers), "--jinja", "--reasoning", "off"]
    if args.no_repack:
        command.append("--no-repack")
    meta = {
        "model":spec.get("model","Qwen3-"+("8B" if "8b" in args.model else "4B")),"variant":args.model,
        "files":{spec["file"]:spec["sha256"]},"weightBytes":spec["bytes"],"runtime":runtime,
        "packages":{"llama.cpp":runtime},"dataSha256":fingerprint,"parallel":args.parallel,"compactSha256":sha(Path(compact.__file__)) if compact else None,"repack":not args.no_repack,"scope":"live" if args.input_single else "subset" if args.only else "frozen",
        "ids":[r["id"] for r in rows],"schemaSha256":sha(HERE.parent/"teacher_schema.json"),
        "promptScriptSha256":sha(HERE.parent/"teacher.py"),"runnerSha256":sha(Path(__file__)),
    }
    if triage:
        meta["triageSha256"]=sha(Path(triage.__file__))
    if choices:
        meta["choicesSha256"]=sha(Path(choices.__file__))
        meta["candidateSha256"]=sha(args.choices)
    if args.conditions:
        meta["conditionsSha256"]=sha(Path(adapter.__file__))
    partial = args.result.with_suffix(".partial.json")
    predictions = {}
    memory = 0
    if args.resume and partial.exists():
        old=json.loads(partial.read_text())
        if any(old.get(k)!=v for k,v in meta.items()):
            raise ValueError("The interrupted run has different model, prompt or input lineage")
        predictions=old["predictions"]
        memory=old.get("peakRssKiB") or 0

    def persist(path):
        tmp=path.with_name(path.name+".writing")
        tmp.write_text(json.dumps({**meta,"peakRssKiB":memory,"predictions":predictions},ensure_ascii=False)+"\n")
        tmp.replace(path)

    with NamedTemporaryFile(mode="w") as secret, args.result.with_suffix(".llama.log").open("w") as log:
        key=token_urlsafe(36)
        secret.write(key+"\n")
        secret.flush()
        proc = subprocess.Popen([*command,"--api-key-file",secret.name], stdout=log, stderr=log)
        try:
            deadline = time.monotonic() + 135
            while time.monotonic() < deadline:
                if proc.poll() is not None:
                    raise RuntimeError("llama-server exited during loading. See the log.")
                try:
                    if request(args.port, "/health",key).get("status")=="ok":
                        break
                except (OSError, urllib.error.URLError):
                    time.sleep(.5)
            else:
                raise TimeoutError("llama-server did not finish loading")
            with ThreadPoolExecutor(max_workers=args.parallel) as pool:
                pending={pool.submit(infer,args.port,key,row,compact,triage,adapter):row["id"]
                         for row in rows if row["id"] not in predictions}
                for result in as_completed(pending):
                    row_id=pending[result]
                    predictions[row_id]=result.result()
                    memory=max(memory,peak_kib(proc.pid) or 0)
                    persist(partial)
                    print(f'{row_id}: {predictions[row_id]["ms"]:.0f} ms',flush=True)
        finally:
            proc.terminate()
            try:
                proc.wait(10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
    persist(args.result)
    partial.unlink(missing_ok=True)


if __name__=="__main__":
    main()
