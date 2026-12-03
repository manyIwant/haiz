// HAIZ Native · assemble native/www after the Vite build: the same local resources the 006 APK
// (1.5.6-preview.006) shipped — app, fonts, models, textures, and the offline 画境 (painted-lab)
// with its Three.js, campus and Atelier assets — plus the RIME pinyin engine for the HAIZ keyboard.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, relative, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const www = resolve(here, "../www");
if (!existsSync(join(www, "index.html"))) { console.error("run the web build first (npm run web)"); process.exit(1); }
// --web: the public web preview (preview/haiz-native-004 branch). Same app and 画境, plus what the APK leaves
// out: the bench page, the ORT WebAssembly runtime, the duplicate glb and the 3D campus at its usual URL.
const WEB = process.argv.includes("--web");

// the APK carries only what the app uses (the bench page and 004 references stay on the web preview)
if (!WEB) for (const n of ["bench.html", "ref", "ort", "lab-assets"]) rmSync(join(www, n), { recursive: true, force: true });
if (!WEB) for (const f of readdirSync(join(www, "assets"))) if (/^bench-/.test(f)) rmSync(join(www, "assets", f));
// The research page and its weights are included only in web or opt-in test builds.
if (!WEB && process.env.HAIZ_INTEL_LAB !== "1") {
  rmSync(join(www, "intelligence-lab.html"), { force: true });
  rmSync(join(www, "models", "char-boundary"), { recursive: true, force: true });
  for (const file of readdirSync(join(www, "assets"))) if (file.startsWith("intelligence-lab-")) rmSync(join(www, "assets", file));
}
// R7 is a standalone web experiment.
if (!WEB) {
  rmSync(join(www, "structure-lab.html"), { force: true });
  rmSync(join(www, "exp4-continuation-lab.html"), { force: true });
  rmSync(join(www, "models", "structure"), { recursive: true, force: true });
  rmSync(join(www, "models", "exp4-structure"), { recursive: true, force: true });
  for (const file of readdirSync(join(www, "assets"))) if (file.startsWith("structure-lab-") || file.startsWith("exp4-continuation-lab-")) rmSync(join(www, "assets", file));
}
// Native 004: Android always runs models through the native ONNX Runtime (HaizInfer), so the WebAssembly
// build of ONNX Runtime (12.4 MB, 3.1 MB compressed) is only for the browser preview. The small JS
// loader chunk stays: it is never imported on Android, and keeping it means no code path can break.
if (!WEB) for (const f of readdirSync(join(www, "assets"))) if (/^ort-wasm.*\.wasm$/.test(f)) rmSync(join(www, "assets", f));

// 画境 · the main site's painted-lab, local, exactly as the 006 APK packaged it
const paint = join(www, "painting");
rmSync(paint, { recursive: true, force: true });
mkdirSync(paint, { recursive: true });
const skip = (src) => { const b = basename(src); return !(b === "tools" || b.endsWith(".md")); };
// Native 004: twin/assets/runtime (the 3D campus, 96.6 MB) is no longer packed: it is the `twin3d` resource
// pack (scripts/twin-pack.mjs), served to the page under the same URL by MainActivity once verified.
// campus-v3/architecture.glb is byte-identical to models/architecture.glb (11.7 MB): MainActivity
// answers that URL from the one copy, so the page sees no difference.
const DEDUPE = new Set([join(repo, "lanren/assets/campus-v3/architecture.glb")]);
const skipApk = (src) => skip(src) && (WEB || !DEDUPE.has(src));
for (const n of ["lanren/painted-lab", "lanren/vendor/three", "lanren/map", "lanren/ruhua-stroll", "lanren/assets/campus-v3", "lanren/assets/stroll", "lanren/assets/toon"])
  cpSync(join(repo, n), join(paint, n), { recursive: true, filter: skipApk });
if (createHash("sha256").update(readFileSync(join(www, "models/architecture.glb"))).digest("hex") !== createHash("sha256").update(readFileSync([...DEDUPE][0])).digest("hex")) { console.error("architecture.glb copies differ: dedupe would change the 画境 model"); process.exit(1); }
for (const n of ["assets/walk/campus.json", "assets/walk/icon.svg", "twin/assets/phase1/gate.glb"]) { mkdirSync(dirname(join(paint, n)), { recursive: true }); cpSync(join(repo, n), join(paint, n)); }
// the embedded home link returns to the app's own 入画 page instead of nesting another app
writeFileSync(join(paint, "painted-lab.html"), readFileSync(join(repo, "painted-lab.html"), "utf8").replace('href="index.html"', 'href="../index.html#/wander" target="_top"'));

if (WEB) cpSync(join(repo, "twin/assets/runtime"), join(paint, "twin/assets/runtime"), { recursive: true, filter: skip });

// RIME (librime → WebAssembly, luna_pinyin): the engine behind the HAIZ keyboard
const rime = join(www, "rime");
mkdirSync(rime, { recursive: true });
const rd = resolve(here, "../web/node_modules/jsh_rime/data");
for (const f of readdirSync(rd)) cpSync(join(rd, f), join(rime, f));

// fingerprint every shipped file
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(www);
const manifest = Object.fromEntries(files.map((f) => [relative(www, f), createHash("sha256").update(readFileSync(f)).digest("hex")]));
if (!WEB) writeFileSync(resolve(here, "../www-manifest.json"), JSON.stringify(manifest, null, 1));
const mb = files.reduce((a, f) => a + statSync(f).size, 0) / 1048576;
console.log(`www: ${files.length} files, ${mb.toFixed(1)} MiB`);
