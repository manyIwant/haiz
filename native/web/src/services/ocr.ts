/**
 * OcrService: an image becomes text on this phone. The original image stays linked to the text
 * it produced (kept locally as a small JPEG next to the message) and is never uploaded.
 * Without the OCR pack the button still works: it explains what to install and keeps the image.
 */
import { recognize, parseKeys, type OcrResult, type Rgba } from "../intel/ocr/ppocr";
import { openSession, type OrtSession } from "./ort";
import { packFile, packState, onRemove, manifest, packBytes, fmtMB } from "./assets";

let loaded: Promise<{ det: OrtSession; rec: OrtSession; keys: string[] }> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

function release() {
  const l = loaded; loaded = null;
  void l?.then((m) => { void m.det.release(); void m.rec.release(); }).catch(() => {});
}
onRemove("ocr", release);

async function engine() {
  return (loaded ??= (async () => {
    const [d, r, k] = await Promise.all([packFile("ocr", "ppocr-v4-mobile-det.onnx"), packFile("ocr", "ppocr-v4-mobile-rec.onnx"), packFile("ocr", "ppocr-v4-mobile-keys.txt")]);
    const keysTxt = k.bytes ? new TextDecoder().decode(k.bytes) : await (await fetch(k.path!)).text().catch(() => "");
    const [det, rec] = await Promise.all([openSession("ocr-det", d, { threads: 2 }), openSession("ocr-rec", r, { threads: 2 })]);
    return { det, rec, keys: parseKeys(keysTxt) };
  })().catch((e) => { loaded = null; throw e; }));
}

export function ocrStatus(): { ready: boolean; note: string } {
  const s = packState("ocr");
  if (s.state === "ready") return { ready: true, note: "本机识别图片中的文字，不上传" };
  const p = manifest().find((x) => x.id === "ocr")!;
  return { ready: false, note: `需要先下载「文字识别」资源包（${fmtMB(packBytes(p))}），在 我的 → 资源包` };
}

/** decode to pixels, longest side ≤ 1600 (enough for notices; keeps memory small) */
export async function toPixels(f: Blob, maxSide = 1600): Promise<{ img: Rgba; thumb: string }> {
  const bmp = await createImageBitmap(f);
  const r = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * r), h = Math.round(bmp.height * r);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, w, h); bmp.close();
  const data = g.getImageData(0, 0, w, h).data;
  // the kept copy: ≤ 720 px JPEG, linked to the message, local only
  const t = Math.min(1, 720 / Math.max(w, h)); const c2 = document.createElement("canvas"); c2.width = Math.round(w * t); c2.height = Math.round(h * t);
  c2.getContext("2d")!.drawImage(c, 0, 0, c2.width, c2.height);
  return { img: { width: w, height: h, data }, thumb: c2.toDataURL("image/jpeg", 0.7) };
}

export async function recognizePixels(img: Rgba): Promise<OcrResult & { engine: string }> {
  const e = await engine();
  clearTimeout(idle);
  try {
    const r = await recognize(img, async (m, x) => {
      const s = m === "det" ? e.det : e.rec;
      const [o] = await s.run([{ name: s.inputNames[0], type: "float32", dims: x.dims, data: x.data }]);
      return { data: o.data, dims: o.dims };
    }, e.keys);
    return { ...r, engine: `PP-OCRv4 · ${e.det.engine === "native-ort" ? "本机 ONNX Runtime" : "ONNX Runtime Web"}` };
  } finally {
    // models are ~60 MB in memory; let go after a minute without use
    idle = setTimeout(release, 60_000);
  }
}

export async function recognizeImage(f: Blob): Promise<{ text: string; engine: string; ms: number; thumb?: string; lines?: OcrResult["lines"] }> {
  const st = ocrStatus();
  if (!st.ready) throw new Error(st.note);
  const { img, thumb } = await toPixels(f);
  const r = await recognizePixels(img);
  return { text: r.text, engine: r.engine, ms: r.ms.total, thumb, lines: r.lines };
}
