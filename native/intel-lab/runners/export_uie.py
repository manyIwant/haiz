"""Export PaddleNLP UIE (nano / micro / mini) to ONNX and an INT8 dynamic-quantized copy.
Prints sizes, sha256 and a Paddle reference extraction for parity checks."""
import hashlib, json, os, shutil, sys, glob

name = sys.argv[1]  # e.g. uie-nano
out = sys.argv[2]
os.makedirs(out, exist_ok=True)
from paddlenlp import Taskflow
schema = ["时间", "地点", "科目", "作业"]
ie = Taskflow("information_extraction", schema=schema, model=name)
texts = ["周日晚自习之前把物理实验报告交给课代表，数学练习册做到第38页", "参加合唱的同学周一下午五点到音乐教室集合"]
print("[paddle reference]", json.dumps(ie(texts), ensure_ascii=False, default=str)[:1500], flush=True)
home = os.path.expanduser("~/.paddlenlp/taskflow/information_extraction/" + name)
cands = glob.glob(home + "/**/inference.pdmodel", recursive=True) + glob.glob(home + "/**/model.pdmodel", recursive=True) + glob.glob(home + "/**/*.json", recursive=True)
print("[files]", [p for p in glob.glob(home + "/**/*", recursive=True)][:40], flush=True)
static = None
for p in glob.glob(home + "/**/*.pdmodel", recursive=True):
    static = p; break
assert static, "no static model found"
d = os.path.dirname(static)
base = os.path.splitext(os.path.basename(static))[0]
vocab = (glob.glob(home + "/**/vocab.txt", recursive=True) + glob.glob(os.path.expanduser("~/.paddlenlp/models/**/vocab.txt"), recursive=True))[0]
shutil.copy(vocab, os.path.join(out, "vocab.txt"))
fp32 = os.path.join(out, "model.fp32.onnx")
rc = os.system(f"paddle2onnx --model_dir {d} --model_filename {base}.pdmodel --params_filename {base}.pdiparams --save_file {fp32} --opset_version 13 --enable_onnx_checker True")
assert rc == 0 and os.path.exists(fp32), "paddle2onnx failed"
q = os.path.join(out, "model.onnx")
rc = os.system(f"{sys.executable} {os.path.dirname(os.path.abspath(__file__))}/fold_quantize.py {fp32} {fp32} {q}")
assert rc == 0 and os.path.exists(q), "fold / quantize failed"
def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""): h.update(b)
    return h.hexdigest()
info = {n: {"bytes": os.path.getsize(os.path.join(out, n)), "sha256": sha(os.path.join(out, n))} for n in ["model.onnx", "model.fp32.onnx", "vocab.txt"]}
import onnxruntime as ort
s = ort.InferenceSession(q)
info["inputs"] = [i.name for i in s.get_inputs()]; info["outputs"] = [o.name for o in s.get_outputs()]
json.dump(info, open(os.path.join(out, "export.json"), "w"), indent=1)
print("[export]", name, json.dumps(info), flush=True)
