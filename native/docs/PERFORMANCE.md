# HAIZ Native 004 · Performance report

## vivo S10 report (`haiz-perf-2026-11-29-01-40-15.json`, Native 003.1)

- **Device:** vivo V2121A, Android 13, 90 Hz, 360 × 800 CSS px at DPR 3, WebView 157.
- **Memory at the time:** 1659 MB of 7516 MB available, app PSS 359 MB, thermal normal.
- **Run:** 28 s across #/me, #/today, #/study and #/campus, 1641 frames.
- **Overall:** 20.8 % of frames dropped. Only **one** long JS task (50 ms) in the whole run.

| Where | What the frames show |
|---|---|
| #/me, 40:05–40:14, no route change, no 3D, no material experiment on | Page fps 13–30. Native frame total p50 113–238 ms, max 599 ms. RenderThread p95 up to 311 ms. GPU p95 under 13 ms (mostly under 5) |
| #/today and #/campus, route changes | fps 50–79, RenderThread p95 25–45 ms |
| #/me, quiet seconds (39:58, 40:04) | fps 89–90, RenderThread p95 ≈ 15 ms |

**Reading.** The main thread is not the bottleneck: no long tasks, and the DOM node count is flat. Neither is the GPU. The time goes into the **WebView's RenderThread**. On Android WebView, Chromium's compositor draw and GPU raster run inside the app's RenderThread, so this means raster and compositing work: blur passes, large shadowed layers, layer re-uploads. This work is done at DPR 3, which is 9 × the pixels of a CSS px. It spikes on #/me in seconds without navigation, which points at something on that page being re-rastered while scrolling.

On #/me, these elements carry a backdrop blur (measured in Chromium at the same viewport):

- the large theme switch (12 px blur, with a 2 px blur on its knob);
- the dock (22 px blur);
- an always-mounted, hidden keyboard sheet (22 px blur; `visibility: hidden`).

A desktop Chromium run with the same viewport shows no difference with or without them, so the cost is specific to the phone's WebView and cannot be settled from here.

**Next measurement (no code needed).** In the 004 build, record 30 s of scrolling #/me twice: once as is, once with 性能面板 → 实验 → 关闭底栏背景模糊 on. If RenderThread p95 drops, the glass is the cause, and the fix is to swap the blur for a flat glaze while the page scrolls. If it does not drop, the next suspects are the shadowed cards and the semester-arc SVG. I did not change rendering on a guess.

**Changed in 004 from this report's page:** the "连续专注天数" streak number on #/me is gone (the brief forbids streaks). It now counts items done.

## Round 2: finding the slow frames without giving up the glass

The glass stays as it is. Nothing in this round replaces a blur with a flat material. What changed is that the phone can now say where the time goes.

**Changed in exp.2**

- **Frame timing by stage.** `HaizNative.frames()` now splits every native frame (FrameMetrics) by stage, each with p50, p95 and max:
  - UI draw;
  - sync (layer texture uploads);
  - **command issue** (where the WebView's compositor and raster run on the RenderThread);
  - swap;
  - input, animation and layout;
  - unknown delay.

  The S10 report only had the total. This split tells raster cost (command issue) apart from texture uploads (sync).
- **The hidden keyboard sheet no longer keeps a 22 px backdrop blur alive while closed.** The blur drops 0.42 s after the sheet has slid out, and returns the instant it opens, so nothing visible changes. A `visibility: hidden` element with a backdrop filter can still cost the compositor a backdrop pass.

**慢帧诊断 (perf panel, about 50 seconds, one tap).** The panel scrolls the current page at a fixed 1,400 px/s for 5 s in each phase. Each phase removes **one** suspect, temporarily, and then puts it back:

| Phase | What is off for those 5 s |
|---|---|
| base | nothing |
| no-glass | every backdrop filter (dock, theme switch and knob, sheets) |
| no-shadow | large box shadows |
| no-svgfx | SVG lighting filters |
| no-blend | mix-blend overlays (`.lit::after`) |
| no-preraster | WebView offscreen pre-raster (native setting, A/B) |
| idle | no scrolling: the floor |
| base-again | nothing, to check that thermal state did not drift |

It saves `haiz-frame-diag-*.json` and shows, for each phase, the p95 of command issue, sync and total.

**How to read it.**

- **If one phase drops command-issue p95 far below base,** that suspect is the cause. The fix then targets that one thing while keeping its look. For example, for glass:
  - blur a smaller, cached layer;
  - reduce the blur radius at DPR 3 only while a scroll is moving, then restore it;
  - promote the blurred element to its own layer, so the backdrop is not re-rastered.
- **If sync dominates,** the problem is layer re-uploads: large layers that change every frame.
- **If base and base-again differ a lot,** the phone was throttling, and the run should be repeated cool.

**Needed from you:** on the S10, open #/me, then 性能面板 → 慢帧诊断. Send the saved JSON. A desktop Chromium run shows no difference between phases, so only the phone can settle this.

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
