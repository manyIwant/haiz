import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { build } from "vite";
import react from "@vitejs/plugin-react";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (!process.argv[2]) throw new Error("Usage: node build-structure-preview.mjs EMPTY_OUTPUT_DIRECTORY");
const out = resolve(process.argv[2]);
const fieldsArg = process.argv.indexOf("--fields");
const fieldsRoot = fieldsArg < 0 ? null : resolve(process.argv[fieldsArg + 1]);
const fusionArg = process.argv.indexOf("--fusion");
const fusionRoot = fusionArg < 0 ? null : resolve(process.argv[fusionArg + 1]);
const external = process.argv.includes("--external-diagnostics");
const unified = process.argv.includes("--unified");
const product = process.argv.includes("--product-validation");
const segmentArg = process.argv.indexOf("--segments");
if (segmentArg >= 0 && (!product || !process.argv[segmentArg + 1])) throw Error("--segments MODEL_DIR requires --product-validation");
const segments = segmentArg < 0 ? null : resolve(process.argv[segmentArg + 1]);
const segmentApk = process.argv.includes("--segment-apk");
const actionFields = segments != null && existsSync(resolve(segments,"action-fields.onnx"));
if (segmentApk && (!unified || !segments)) throw Error("--segment-apk requires --unified and --segments MODEL_DIR");
if (product && !unified) throw Error("--product-validation requires --unified");
if (fusionRoot && !fieldsRoot) throw Error("--fusion requires --fields MODEL_DIR");
if (external && !fusionRoot) throw Error("--external-diagnostics requires --fusion MODEL_DIR");
if (unified && !fusionRoot && !segmentApk) throw Error("--unified requires --fusion MODEL_DIR");
const transformer = fieldsRoot !== null || process.argv.includes("--transformer");
if (existsSync(out)) throw new Error("Choose a new output directory");
await build({
  configFile: false, root: web, base: "./", publicDir: false,
  define: {"import.meta.env.VITE_HAIZ_FUSION":JSON.stringify(fusionRoot?"1":"0"),
    "import.meta.env.VITE_HAIZ_EXTERNAL_DIAGNOSTICS":JSON.stringify(external?"1":"0"),
    "import.meta.env.VITE_HAIZ_UNIFIED":JSON.stringify(unified?"1":"0"),
    "import.meta.env.VITE_HAIZ_PRODUCT_VALIDATION":JSON.stringify(product?"1":"0"),
    "import.meta.env.VITE_HAIZ_SEGMENT_LAB":JSON.stringify(segments?"1":"0"),
    "import.meta.env.VITE_HAIZ_SEGMENT_APK":JSON.stringify(segmentApk?"1":"0"),
    "import.meta.env.VITE_HAIZ_SEGMENT_ACTION":JSON.stringify(actionFields?"1":"0")},
  plugins: [react()],
  build: {
    outDir: out, target: "es2020",
    rollupOptions: { input: segmentApk ? {unified: resolve(web,"unified-lab.html")} : {
      structure: resolve(web,"structure-lab.html"),
      r6: resolve(web,"intelligence-lab.html"),
      ...(transformer ? { transformer: resolve(web,"exp4-continuation-lab.html") } : {}),
      ...(fieldsRoot ? { fields: resolve(web,"rbt3-fields-lab.html") } : {}),
      ...(fusionRoot ? { fusion: resolve(web,"fusion-lab.html") } : {}),
      ...(unified ? { unified: resolve(web,"unified-lab.html") } : {}),
    } },
  },
});
mkdirSync(resolve(out,"ort"), { recursive:true });
for (const file of ["ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.mjs"]) {
  cpSync(resolve(web,"node_modules/onnxruntime-web/dist",file),resolve(out,"ort",file));
}
for (const folder of segmentApk ? ["clause"] : ["clause", "char-boundary", "structure", ...(transformer ? ["exp4-structure"] : [])]) {
  cpSync(resolve(web,"public/models",folder),resolve(out,"models",folder),{ recursive:true });
}
if (fieldsRoot) cpSync(fieldsRoot,resolve(out,"models/rbt3-fields"),{recursive:true});
if (fusionRoot) cpSync(fusionRoot,resolve(out,"models/fusion"),{recursive:true});
if (segments) {
  mkdirSync(resolve(out,"models/unified-segments"), {recursive:true});
  for (const name of ["head.onnx","verifier.json", ...(actionFields ? ["action-fields.onnx"] : [])]) cpSync(resolve(segments,name),resolve(out,"models/unified-segments",name));
  cpSync(resolve(segments,"r9"),resolve(out,"models/rbt3-fields/r9"),{recursive:true});
}
if (external) {
  const lab = resolve(web, "../intel-lab/pretrained");
  execFileSync("python3", [resolve(lab,"report.py"),"--combined",resolve(lab,"results/external-comparison.json.gz"),
    resolve(out,"external-diagnostics.html")], {stdio:"inherit"});
}
if (unified) {
  const lab = resolve(web, "../intel-lab");
  const reports = segmentApk ? [] : [
    [product?"unified/product/results/product-results.gz":"unified/results/unified.json.gz","unified-replay.html"],
    ...(product ? [
      ["unified/product/results/with-teachers.gz","unified-teachers.html"],
      ["unified/product/results/teacher-development.gz","unified-teacher-development.html"],
      ["unified/next/results/evaluation.gz","unified-independent.html"],
      ["unified/next/results/confirmation.gz","unified-confirmation.html"],
      ["unified/next/results/scope-prospective.gz","unified-scope.html"],
      ["unified/next/results/condition-heads-independent.gz","unified-condition-heads.html"],
      ["unified/next/results/condition-heads-prospective.gz","unified-condition-prospective.html"],
      ["unified/next/results/link-condition-final.gz","unified-condition-linker.html"],
      ["unified/next/results/link-condition-prospective-final.gz","unified-linker-prospective.html"],
      ["unified/next/results/link-condition-merge-audit.gz","unified-linker-merge-audit.html"],
    ] : []),
  ];
  for (const [archive,name] of reports) {
    const extra=name==="unified-independent.html"?[
      "--triage",resolve(lab,"unified/next/results/teacher-triage.json"),
      "--choices",resolve(lab,"unified/next/results/teacher-choices.json"),
      "--conditions",resolve(lab,"unified/next/results/teacher-conditions.json"),
    ]:name==="unified-scope.html"?[
      "--conditions",resolve(lab,"unified/next/results/teacher-conditions-prospective.json"),
    ]:[];
    execFileSync("python3", [resolve(lab,"pretrained/report.py"),"--combined",resolve(lab,archive),resolve(out,name),...extra], {stdio:"inherit"});
  }
  if (product) {
    execFileSync("python3", [resolve(lab,"unified/next/research_replay.py"),
      resolve(lab,"unified/next/results"),resolve(out,"unified-candidates.html")], {stdio:"inherit"});
  }
  cpSync(resolve(lab,"unified/product/author.html"),resolve(out,"unified-author.html"));
}
cpSync(resolve(out,segmentApk ? "unified-lab.html" : fusionRoot ? "fusion-lab.html" : fieldsRoot ? "rbt3-fields-lab.html" :
  transformer ? "exp4-continuation-lab.html" : "structure-lab.html"),resolve(out,"index.html"));
