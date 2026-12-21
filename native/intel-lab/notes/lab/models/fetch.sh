#!/bin/sh
# Optional: keep the OCR models next to the lab page (index.html?models=local). Apache-2.0, PaddlePaddle via RapidOCR.
set -e
cd "$(dirname "$0")"
B=https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.0/onnx/PP-OCRv6
curl -sSLo PP-OCRv6_det_small.onnx $B/det/PP-OCRv6_det_small.onnx
curl -sSLo PP-OCRv6_rec_small.onnx $B/rec/PP-OCRv6_rec_small.onnx
sha256sum PP-OCRv6_det_small.onnx PP-OCRv6_rec_small.onnx
