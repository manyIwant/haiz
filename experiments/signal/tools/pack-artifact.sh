#!/usr/bin/env bash
# Stage experiments/signal as a self-contained bundle (for hosts that serve no .glb/.bin):
# binaries become <name>.json = {"b64": "..."} and the pages get <meta name="haiz-pack" content="b64">.
# Usage: experiments/signal/tools/pack-artifact.sh <outDir>   (run from the repository root)
set -euo pipefail
OUT=${1:?outDir}; S=experiments/signal
rm -rf "$OUT"; mkdir -p "$OUT/app" "$OUT/lib" "$OUT/lanren/assets/campus-v3" "$OUT/lanren/rings/data" "$OUT/assets/walk"
sed -e 's#<meta name="haiz-root" content="../../">#<meta name="haiz-root" content="./"><meta name="haiz-pack" content="b64">#' "$S/index.html" > "$OUT/index.html"
sed -e 's#<meta name="haiz-root" content="../../../">#<meta name="haiz-root" content="../"><meta name="haiz-pack" content="b64">#' "$S/app/index.html" > "$OUT/app/index.html"
cp "$S"/lib/*.js "$OUT/lib/"
cp lanren/assets/tree.json "$OUT/lanren/assets/"; cp lanren/rings/data/climate.json "$OUT/lanren/rings/data/"; cp assets/walk/campus.json "$OUT/assets/walk/"
for f in lanren/assets/tree.glb lanren/assets/island.glb lanren/assets/rosettes.bin lanren/assets/campus-v3/architecture.glb lanren/rings/data/climate.bin; do
  { printf '{"b64":"'; base64 -w0 "$f"; printf '"}'; } > "$OUT/$f.json"
done
