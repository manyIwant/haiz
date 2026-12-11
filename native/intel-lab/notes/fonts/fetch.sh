#!/bin/sh
# Handwriting fonts used to render the bench (SIL Open Font License 1.1, Google Fonts repository).
# They are not committed (15 MB); this script fetches and verifies them.
set -e
cd "$(dirname "$0")"
B=https://raw.githubusercontent.com/google/fonts/main/ofl
curl -sSLo LongCang-Regular.ttf $B/longcang/LongCang-Regular.ttf
curl -sSLo ZhiMangXing-Regular.ttf $B/zhimangxing/ZhiMangXing-Regular.ttf
curl -sSLo MaShanZheng-Regular.ttf $B/mashanzheng/MaShanZheng-Regular.ttf
sha256sum -c SHA256SUMS
