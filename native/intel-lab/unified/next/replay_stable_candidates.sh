#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 4 ]]; then
  printf '%s\n' 'Usage: replay_stable_candidates.sh STUDY_DIR PYTHON FROZEN_JSONL OUTPUT_PREFIX' >&2
  exit 2
fi

study=$1
python=$2
raw=$3
prefix=$4
next=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo=$(cd "$next/../../../.." && pwd)
register="$repo/native/web/tests/register.mjs"
r9="$study/assets/public/models/rbt3-fields/r9"
sha=$(sha256sum "$raw" | cut -d' ' -f1)

TZ=Asia/Shanghai node --import "$register" "$next/capture-veto.mjs" "$r9" "$raw" "$sha" "$prefix-capture.gz" prospective &
capture=$!
node --import "$register" "$next/contextual-inputs.mjs" "$r9/vocab.txt" "$raw" "$prefix-prospective.tokens.json"
OPENBLAS_NUM_THREADS=1 "$python" -B "$next/replay_segments_onnx.py" \
  "$study/contextual-polarity-model/encoder-output.onnx" "$study/contextual-polarity-model/recipe.json" \
  "$study/segment-model/head.onnx" "$study/segment-model/head.json" "$prefix-fresh-candidates.gz" \
  --suite prospective "$raw" "$prefix-prospective.tokens.json"

"$python" -B - "$prefix" "$study" <<'PY'
import gzip
import json
import sys

prefix, work = sys.argv[1:]

def load(filename):
    with gzip.open(filename, "rt", encoding="utf-8") as file:
        return json.load(file)

candidates = load(work + "/edit-candidates.gz")
candidates["eval"]["prospective"] = load(prefix + "-fresh-candidates.gz")["eval"]["prospective"]
with gzip.open(prefix + "-candidates.gz", "wt", encoding="utf-8") as output:
    json.dump(candidates, output, ensure_ascii=False)
PY

wait "$capture"
TZ=Asia/Shanghai node --import "$register" "$next/segment-edits.mjs" score \
  "$prefix-candidates.gz" "$study/edit-verifier/model.json" "$prefix-capture.gz" "$next/results/link-condition-final.gz" \
  "$prefix-stable.gz" "$prefix-stable.json" "$sha"
