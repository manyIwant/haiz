#!/usr/bin/env bash
# Build a separate debug APK that opens the offline research Lab.
set -euo pipefail
if [[ $# != 2 ]]; then echo "Usage: $0 CHECKSUMMED_LAB_MODEL_DIR NEW_OUTPUT_DIR" >&2; exit 2; fi
models="$(cd "$1" && pwd)"
mkdir -p "$2"
out="$(cd "$2" && pwd)"
repo="$(cd "$(dirname "$0")/../../../.." && pwd)"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:?Set Android SDK path}}"
bt="$sdk/build-tools/36.0.0"
cd "$repo"
if [[ -e native/www || -L native/www ]]; then
  echo "Build from a research checkout without a staged native/www directory." >&2
  exit 1
fi
(cd "$models" && sha256sum -c SHA256SUMS.txt)
node native/web/scripts/build-structure-preview.mjs "$out/web" --unified --product-validation --segments "$models" --segment-apk
ln -s "$out/web" native/www
trap 'if [[ -L native/www && "$(readlink native/www)" == "$out/web" ]]; then unlink native/www; fi' EXIT
(cd native && ./node_modules/.bin/cap sync android)
export HAIZ_UNIFIED_SEGMENT_LAB=1
if [[ -f "$models/action-fields.onnx" ]]; then export HAIZ_VERSION_CODE="${HAIZ_VERSION_CODE:-2112}"; fi
(cd native/android && "${HAIZ_GRADLE:-./gradlew}" --no-daemon --max-workers 2 :app:assembleDebug :app:testDebugUnitTest)
apk="$out/HAIZ-Unified-Lab.apk"
cp native/android/app/build/outputs/apk/debug/app-debug.apk "$apk"
"$bt/aapt2" dump badging "$apk" > "$out/apk-badging.txt"
rg -q "name='space.haiz.app.preview.unifiedlab'" "$out/apk-badging.txt"
"$bt/apksigner" verify --verbose --print-certs "$apk" > "$out/apk-signature.txt"
python - "$apk" > "$out/model-inventory.txt" <<'PY'
import hashlib, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as apk:
    prefix = "assets/public/models/"
    names = {"clause/model.onnx", "rbt3-fields/r9/model.onnx", "unified-segments/head.onnx", "unified-segments/verifier.json"}
    optional = "unified-segments/action-fields.onnx"
    if prefix + optional in apk.namelist():
        names.add(optional)
    assert {n.removeprefix(prefix) for n in apk.namelist() if n.endswith(".onnx")} == {n for n in names if n.endswith(".onnx")}
    total = 0
    for item in sorted(names):
        data = apk.read(prefix + item)
        total += len(data)
        print(hashlib.sha256(data).hexdigest(), len(data), item)
    assert total == 42410519 + (331777 if optional in names else 0) and total < 100_000_000
    print("Total", total)
PY
(cd "$out" && sha256sum HAIZ-Unified-Lab.apk > SHA256SUMS.txt)
