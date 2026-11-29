# HAIZ Native 004 · APK and resource pack size audit

Measured on the signed 1.8.1-native.003.1 APK (versionCode 2111, 117.6 MB compressed), entry by entry. The Native 004 build adds ONNX Runtime; its numbers come from the official `onnxruntime-android:1.24.3` AAR.

## 1. Where the 117.6 MB goes (2111)

| Compressed | Raw | What | Notes |
|---:|---:|---|---|
| 82.1 MB | ≈ 97 MB | `assets/public/painting/twin` | 3D campus: glb meshes plus 69 PNG textures (≈ 64 MB of textures) |
| 5.5 MB | 15.2 MB | `painting/lanren` | 榄仁 painting assets |
| 4.1 MB | 8.6 MB | `rime/luna_pinyin.table.bin` | HAIZ keyboard dictionary |
| 3.6 MB | 3.6 MB | `img/campus` | already-compressed photos |
| 3.5 MB | 11.7 MB | `models/architecture.glb` | **duplicated** as `painting/lanren/assets/campus-v3/architecture.glb` (another 3.5 MB) |
| 2.9 MB | | `tree.glb` | |
| 2.4 MB | | `classes.dex` | |
| rest | | web bundle, fonts, icons | |

The 3D campus is 70 % of the download. Everything else together is about 35 MB.

## 2. What Native 004 adds

| Item | In the APK | Note |
|---|---:|---|
| ONNX Runtime `libonnxruntime.so`, arm64-v8a | 9.4 MB (25.8 MB raw) | native inference for OCR and Lite |
| ONNX Runtime, armeabi-v7a | 8.6 MB (18.4 MB raw) | only for 32-bit phones; x86 and x86_64 are filtered out (`abiFilters`) |
| Java plugins, web code | < 0.5 MB | |
| **Models** | **0 MB** | No model ships in the APK. OCR (15.6 MB) and Lite (17.1 MB) are optional packs |

Measured on the signed 004 experimental APK in CI: **139.0 MB** compressed (`lib/arm64-v8a` 9.5 MB, `lib/armeabi-v7a` 8.6 MB; everything else matches 2111 entry for entry). `useLegacyPackaging true` keeps the `.so` files compressed in the APK. That makes the download smaller, at the cost of extracting them on install.

## 3. Resource packs (`services/assets.ts`)

| Pack | Files | Size | State |
|---|---|---:|---|
| `ocr` · 本机文字识别 | PP-OCRv4 det (4.7 MB), rec (10.9 MB), keys | 15.6 MB | Real, with sha256 pinned in the manifest |
| `lite` · 本机抽取 | UIE-nano INT8 | 17.1 MB | Measured, but adds no gain over Core (see the model report), so not offered by default |
| `deep` · 本机语言模型 | Qwen3-0.6B MNN | ≈ 480 MB | Listed as unavailable: it needs the MNN runtime in the APK, and it is too slow and too inaccurate today |

Every pack:

- shows its size before downloading;
- needs a tap to start (nothing downloads on its own);
- can be paused and resumed (HTTP Range);
- checks free space first (StatFs);
- verifies sha256 and renames atomically;
- can be deleted;
- falls back when absent: without OCR the image path says so and offers paste.

Downloads are allowed only from github.com, the GitHub release asset hosts and haiz.space.

## 4. Recommendations (not done, they need your decision)

1. **Move the 3D campus (`painting/twin`, 82 MB) into a pack.** The APK would drop to about 54 MB with ONNX Runtime included. The cost is that the 3D campus needs a one-time download, over GitHub, from the phone's own network. Until then it would show the existing 2D painting. This is the only change that matters at this scale, and it changes what a fresh install looks like, so I did not do it without asking.
2. Remove the duplicated `architecture.glb`: 3.5 MB, safe, but it touches the 榄仁 page's asset paths.
3. Re-encode the twin textures. Lossless WebP saves only about 15 %. KTX2/Basis would save more but needs a loader change in the 3D page.
4. Leave the ONNX Runtime **WebAssembly** file (`ort-wasm-simd-threaded.wasm`, 3.1 MB compressed) out of the APK. Android always uses the native runtime, so the file only matters for the browser preview. This is safe; it needs one line in the assemble step.
5. Drop armeabi-v7a: saves 8.6 MB, but 32-bit-only phones could no longer install the app. Not recommended for a school audience with older phones.
