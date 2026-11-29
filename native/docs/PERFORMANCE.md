# HAIZ Native 004 · Performance report

## What is missing

The vivo S10 report named in the brief (`haiz-perf-2026-11-29-01-40-15.json`) was not attached to the request, and I have no phone. Every number below comes from a desktop CPU, a GitHub CI runner or a headless browser, and is labelled with where it came from. None of them is a phone measurement. Once the report is uploaded, or the 004 test APK runs on the S10, the in-app 诊断 tab (我 → 本机智能 → 诊断) exports the same fields as JSON (load time, run time, PSS before and after, available memory, thermal status) so the two can be compared directly.

## Measured

| Path | Where measured | p50 | p95 | Memory |
|---|---|---:|---:|---|
| Core rules + relation engine, one message | desktop Node, 4 cores | 0.3 ms | 1.0 ms | +2 MB RSS |
| Lite UIE-nano INT8, one message | desktop Node, onnxruntime-node | 8–10 ms | | ≈ 165 MB RSS peak |
| OCR PP-OCRv4, notice photo, 30 lines | desktop Node | ≈ 0.2 s | | |
| OCR in a headless browser, ORT-Web WASM, 1 thread, including model load | Chromium (Playwright) | 841 ms | | |
| Deep Qwen3-0.6B ONNX q4, one message | CI runner, 4 x86 cores | 13.3 s | 19.7 s | 3.7 GB RSS peak |

## What the code does to protect a mid-range phone

The S10 is a Dimensity 1100 phone with 8 GB of RAM and a 90 Hz screen.

- **Inference never shares the UI's cores at full priority.** `HaizInferPlugin` runs all models on one background thread (`THREAD_PRIORITY_BACKGROUND`), with at most two intra-op threads and one inter-op thread. The WebView's RenderThread and the compositor keep the big cores.
- **Small bridge traffic.** The OCR recogniser's output (≈ 120 × 6625 floats per line, 3 MB) is reduced to arg-max on the native side before crossing the bridge (≈ 1 KB).
- **Models are released.** Sessions close after 60 s idle, and immediately on `onTrimMemory`. They reload on the next use.
- **Images are bounded.** Images are scaled to at most 1600 px on the longest side before OCR, and to 960 px for detection. Only a ≤ 720 px JPEG thumbnail is kept.
- **Core always runs first** (under 1 ms). A model runs only when Core asks for help and the pack is installed. Today Lite is not offered by default because it adds no measured gain.
- **No Deep model in the app.** At 13 s per message and 3.7 GB on a desktop CPU, a 0.6B model would be slower still on the S10, and could be killed by the system. It also scored worse than Core (see the model report).

## Not measured yet (needs the phone)

- Frame times while scrolling the 案头 and 收件 pages with OCR running in the background.
- Cold start of the 004 build compared with 2111. The extra startup cost should be small: the ORT library loads only on first use, not at launch.
- First-use extraction cost of the compressed `.so` files (legacy packaging).
- OCR on the phone with native ORT. I expect roughly 0.5–1.5 s for a notice photo on the S10's A78 cores at two threads, but this is an estimate, not a measurement.
