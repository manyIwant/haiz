#!/usr/bin/env bash
set -euo pipefail
if [[ $# != 4 ]]; then
  printf 'Usage: %s R8_MODEL R9_DEPLOYED_DIR R10_MODELS_DIR OUT_DIR\n' "$0" >&2
  exit 2
fi
base="$(cd -- "$(dirname -- "$0")/../../.." && pwd)"
r8="$(cd -- "$1" && pwd)"
r9="$(cd -- "$2" && pwd)"
r10="$(cd -- "$3" && pwd)"
mkdir -p -- "$4"
out="$(cd -- "$4" && pwd)"
cd -- "$base"
export TZ=Asia/Shanghai
export PYTHONDONTWRITEBYTECODE=1
f=native/intel-lab/fusion
p=native/intel-lab/pretrained
node_run=(node --import ./native/web/tests/register.mjs)
python "$p/prepare.py" "$out/diagnostic.jsonl"
"${node_run[@]}" "$f/capture.mjs" "$out/diagnostic.jsonl" "$out/capture" \
  Core=rule Claude= R8="$r8" R9-full="$r9/full" R9-expanded="$r9/expanded" \
  R10-biaffine="$r10/biaffine" R10-edges="$r10/edges" R10-gplinker="$r10/size-2000"
FUSION_SPLIT=dev "${node_run[@]}" "$f/compare.mjs" "$out/diagnostic.jsonl" "$out/capture" "$out/compare.json" locked "$f/artifacts/calibration-v2.json"
"${node_run[@]}" "$p/sender-experiment.mjs" "$out/diagnostic.jsonl" "$r9/full" "$out/sender.json"
"${node_run[@]}" "$p/claude-native.mjs" "$out/diagnostic.jsonl" "$out/claude-native.json"
python "$p/report.py" "$out/compare.json" "$out/sender.json" "$out/claude-native.json" "$out/diagnostics.html"
