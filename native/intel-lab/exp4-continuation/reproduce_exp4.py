"""Replay R5's published recipe, retaining its previously unsaved PyTorch checkpoints."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from huggingface_hub import snapshot_download

SOURCES = {
    "teacher": ("hfl/rbt3", "0aa0527ff4170f29e1dfd3eb6ef60dc67e1bf75c"),
    "student": ("hfl/minirbt-h256", "446e1b4012b10946f479563005700c54c9db3f7c"),
}
SEED_COMMIT = "48e027a402cace40475d02ae64594df563b15914"


def main():
    p = argparse.ArgumentParser()
    p.add_argument("output",type=Path)
    p.add_argument("--teacher-dir",type=Path)
    p.add_argument("--student-dir",type=Path)
    p.add_argument("--kd-only",action="store_true")
    args=p.parse_args()
    here=Path(__file__).resolve().parent
    lab=here.parent
    repo=lab.parent.parent
    destination=args.output.resolve()
    if destination.exists():
        p.error("Use a fresh output directory")
    assets={}
    for label,(source,revision) in SOURCES.items():
        supplied=getattr(args,label+"_dir")
        directory=supplied.resolve() if supplied else Path(snapshot_download(
            repo_id=source,revision=revision,allow_patterns=["config.json","vocab.txt","tokenizer.json",
                "tokenizer_config.json","special_tokens_map.json","pytorch_model.bin","model.safetensors","*.md"]))
        if not (directory/"config.json").is_file() or not any(directory.glob("*.safetensors")) and not (directory/"pytorch_model.bin").is_file():
            p.error(f"Incomplete {label} model directory: {directory}")
        assets[label]=str(directory)
    env={**os.environ,"TZ":"Asia/Shanghai","PYTHONDONTWRITEBYTECODE":"1"}
    snapshot=subprocess.check_output(["git","show",SEED_COMMIT+":native/intel-lab/ml/train_r5.py"],cwd=repo,text=True)
    if snapshot!=(lab/"ml/train_r5.py").read_text():
        p.error("Historical trainer differs from checkout")
    cfg=json.loads(subprocess.check_output(["git","show",SEED_COMMIT+":native/intel-lab/ml/r5.json"],cwd=repo))
    subprocess.run(["node","--import","../web/tests/register.mjs","ml/export-data.mjs"],cwd=lab,env=env,check=True)
    subprocess.run(["node","--import","../web/tests/register.mjs","ml/export-predict.mjs","--final"],cwd=lab,env=env,check=True)
    prefix='    d = os.path.join(A.out, name); os.makedirs(d, exist_ok=True)\n'
    if snapshot.count(prefix)!=1:
        raise ValueError("Checkpoint capture hook does not match R5")
    snapshot=snapshot.replace(prefix,prefix+
        '    torch.save({"state_dict": model.state_dict(), "config": model.enc.config.to_dict(), '
        '"metadata": {"provenance": "reproduced_r5_from_pretraining"}}, os.path.join(d, "model.pt"))\n')
    with tempfile.TemporaryDirectory(prefix="haiz-r5-replay-") as tmp:
        script=Path(tmp)/"train_r5_with_checkpoint.py"
        script.write_text(snapshot)
        subprocess.run([sys.executable,str(script),str(destination),
            "--teacher",assets["teacher"],"--student",assets["student"],"--layers",cfg["layers"],
            "--modes","kd" if args.kd_only else cfg["modes"],"--teacher-epochs",str(cfg["teacherEpochs"]),
            "--student-epochs",str(cfg["studentEpochs"]),"--student-lr",str(cfg["studentLr"]),"--beta",str(cfg["beta"])],
            cwd=lab,env=env,check=True)


if __name__=="__main__":
    main()
