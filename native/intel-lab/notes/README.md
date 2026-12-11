# notes · 课堂笔记照片 → 学习内容（实验）

实验代码，不接入正式版入口。结论与全部数字见 [REPORT.md](REPORT.md)，接口见 [CONTRACT.md](CONTRACT.md)。

## 目录
- `data/` 笔记页源文本（DEV / TEST）与 TEST 封存哈希 `seal.json`
- `bench/` 渲染、OCR 运行、评分、课件运行、VLM 运行脚本
- `pipeline/` 管线（结构 → 知识点 → 程序校验 → NoteDoc → 课件），纯 JS，无模型
- `lab/` 实验页 `index.html`（基准照片或实时拍照）与 `teach.html`（打开生成的课件）
- `results/` 测试集图片、金标、各 OCR / VLM 结果、管线结果、课件结果、截图（全部合成数据）

## 复现
依赖：Python 3（pillow、numpy、shapely、rapidocr、onnxruntime）、Node 18+、Playwright（仅课件运行与浏览器 OCR）。

```sh
sh fonts/fetch.sh                      # OFL 手写字体，校验 SHA256SUMS
sh lab/models/fetch.sh                 # PP-OCR onnx 模型（不入库）
python3 bench/render.py --set test --out /tmp/nt     # 先核对 data/seal.json
python3 bench/ocr_run.py /tmp/nt v6-small results/test/ocr-v6-small.json
python3 bench/score_ocr.py results/test/gold.json results/test/ocr-v6-small.json
node bench/score_notes.mjs /tmp/nt results/test/ocr-v6-small.json
# 课件：在仓库根目录 python3 -m http.server 8765 后
node bench/course_run.mjs /tmp/nt results/test/ocr-v6-small.json /tmp/courses --port 8765
```

实验页：在仓库根目录起静态服务，打开 `/native/intel-lab/notes/lab/index.html`；加 `?models=local` 使用本地模型。实时拍照模式在浏览器内识别，照片不出设备。

VLM（可选，4.3 GB）：`python3 bench/vlm_run.py --mode page|formula|hybrid ...`，评分 `bench/score_vlm.py`、`bench/score_hybrid.py`。
