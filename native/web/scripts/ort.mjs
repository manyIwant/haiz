// Copies the ONNX Runtime Web wasm runtime into public/ort/ for the browser preview and the
// Intelligence Lab. The Android APK does not ship it (prepare-www skips ort/): on the phone models
// run on the native ONNX Runtime through the HaizInfer plugin.
import { cpSync, mkdirSync, existsSync } from "node:fs";
const src = "node_modules/onnxruntime-web/dist/";
mkdirSync("public/ort", { recursive: true });
for (const f of ["ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.mjs"]) if (existsSync(src + f)) cpSync(src + f, "public/ort/" + f);
console.log("ort runtime → public/ort/");
