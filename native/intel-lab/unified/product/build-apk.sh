#!/usr/bin/env bash
# Build the separate, debug-signed Unified product without publishing it.
set -euo pipefail
if [[ $# != 2 ]]; then echo "Usage: $0 R9_DEPLOYMENT_DIR OUTPUT_DIR" >&2; exit 2; fi
r9="$(cd "$1" && pwd)"
mkdir -p "$2"
out="$(cd "$2" && pwd)"
repo="$(cd "$(dirname "$0")/../../../.." && pwd)"
cd "$repo"
d=native/www/models/rbt3-fields/r9
export HAIZ_UNIFIED_PRODUCT=1 VITE_HAIZ_UNIFIED_PRODUCT=1
npm --prefix native/web run build
mkdir -p "$d"
printf '%s  %s\n' c9929fe9f6383cb691fe1d7825d97ffa8a91b3c698014ee135c9585961815483 "$r9/model.onnx" | sha256sum -c
cp "$r9"/{model.onnx,clause-model.json,vocab.txt} "$d/"
python - <<'PY'
import hashlib, json
from pathlib import Path
d = Path("native/www/models/rbt3-fields/r9")
meta = json.loads((d/"clause-model.json").read_text())
assert hashlib.sha256((d/"vocab.txt").read_bytes()).hexdigest() == meta["tokenizerSha256"]
models = list(Path("native/www").rglob("*.onnx"))
assert sum(m.stat().st_size for m in models if "structure" not in m.parts and "exp4-structure" not in m.parts) < 100_000_000
PY
(
  cd native
  node scripts/prepare-www.mjs
  ./node_modules/.bin/cap sync android
)
(
  cd native/android
  "${HAIZ_GRADLE:-./gradlew}" --no-daemon --max-workers 2 :app:assembleDebug :app:testDebugUnitTest
)
apk="$out/HAIZ-Unified-Android.apk"
cp native/android/app/build/outputs/apk/debug/app-debug.apk "$apk"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Set Android SDK path}}"
bt="$sdk/build-tools/36.0.0"
"$bt/aapt2" dump badging "$apk" > "$out/apk-badging.txt"
grep -q "name='space.haiz.app.preview.unified'" "$out/apk-badging.txt"
"$bt/apksigner" verify --verbose --print-certs "$apk" > "$out/apk-signature.txt"
python - "$apk" > "$out/model-inventory.txt" <<'PY'
import hashlib, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    models = [entry for entry in z.infolist() if entry.filename.endswith(".onnx")]
    assert any(f.filename.endswith("/r9/model.onnx") for f in models)
    assert sum(f.file_size for f in models) < 100_000_000
    for f in models:
        print(hashlib.sha256(z.read(f)).hexdigest(), f.file_size, f.filename)
    print("Total", sum(f.file_size for f in models))
PY
(cd "$out"; sha256sum HAIZ-Unified-Android.apk > SHA256SUMS.txt)
