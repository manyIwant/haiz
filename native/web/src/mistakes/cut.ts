/**
 * 错题本 · from a photo of a marked paper to slips, in the browser. The photo is scaled down once,
 * read for red ink (redink.ts), and each confirmed cut becomes two small JPEGs: as marked, and with
 * the red lifted off. The photo of the whole paper is never kept.
 */
import { findMarks, proposeCuts, liftRed, type Cut, type Img, type Mark } from "./redink";

export type Paper = { canvas: HTMLCanvasElement; img: Img; marks: Mark[]; cuts: Cut[]; url: string };

const MAX_W = 1100;

export async function readPaper(src: Blob | HTMLCanvasElement): Promise<Paper> {
  let bmp: CanvasImageSource, w: number, h: number;
  if (src instanceof HTMLCanvasElement) { bmp = src; w = src.width; h = src.height; }
  else {
    const b = await createImageBitmap(src);
    bmp = b; w = b.width; h = b.height;
  }
  const s = Math.min(1, MAX_W / w);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * s); canvas.height = Math.round(h * s);
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const d = g.getImageData(0, 0, canvas.width, canvas.height);
  const img: Img = { data: d.data, width: d.width, height: d.height };
  const marks = findMarks(img);
  const cuts = proposeCuts(img, marks);
  return { canvas, img, marks, cuts, url: canvas.toDataURL("image/jpeg", 0.82) };
}

/** the cut as two JPEGs at most 720 px wide: as marked, and with the red ink lifted */
export function slipImages(p: Paper, c: { y0: number; y1: number; x0: number; x1: number }) {
  const sw = Math.max(1, Math.round(c.x1 - c.x0)), sh = Math.max(1, Math.round(c.y1 - c.y0));
  const s = Math.min(1, 720 / sw);
  const W = Math.round(sw * s), H = Math.round(sh * s);
  const a = document.createElement("canvas"); a.width = W; a.height = H;
  const ga = a.getContext("2d", { willReadFrequently: true })!;
  ga.drawImage(p.canvas, c.x0, c.y0, sw, sh, 0, 0, W, H);
  const d = ga.getImageData(0, 0, W, H);
  const lifted = liftRed({ data: d.data, width: W, height: H });
  const b = document.createElement("canvas"); b.width = W; b.height = H;
  b.getContext("2d")!.putImageData(new ImageData(lifted.data as any, W, H), 0, 0);
  return { img: a.toDataURL("image/jpeg", 0.8), plain: b.toDataURL("image/jpeg", 0.8), w: W, h: H };
}

/** a quick look, for 收件: does this picture carry a teacher's crosses? */
export async function looksMarked(f: Blob): Promise<boolean> {
  try { const p = await readPaper(f); return p.cuts.some((c) => c.sure); } catch { return false; }
}

/** a photo picked in 收件 that turned out to be a marked paper, handed to the 错题本 */
let handed: Blob | null = null;
export const handPaper = (f: Blob | null) => { handed = f; };
export const takePaper = () => { const f = handed; handed = null; return f; };
