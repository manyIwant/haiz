// HAIZ Notes · one call from OCR lines to a NoteDoc (schema haiz-note/1, see CONTRACT.md).
// The pipeline never needs the network and never calls a language model.
import { structure } from './structure.mjs';
import { organize } from './organize.mjs';

export const PIPELINE_VERSION = 'notes-b1';

export function understand(ocrLines, { size = null, ocr = 'unknown', judge = null, now = null } = {}) {
  const S = structure(ocrLines);
  const O = organize(S.lines, { judge });
  const blocks = S.lines.map((l) => ({
    id: `b${l.n + 1}`, n: l.n, kind: l.kind, aside: l.aside, text: l.text, conf: +l.conf.toFixed(3), origin: 'recognized',
    rows: l.rows.map((r) => ({ text: r.text, quad: unionQuad(r.segs.map((s) => s.quad)) })),
    frags: l.frags.map((f) => ({ text: f.text, quad: f.quad })),
  }));
  for (const k of O.knowledge) k.block = `b${k.line + 1}`;
  const level = O.objects.length ? 3 : O.review.length ? 2 : blocks.length ? 1 : 0;
  return {
    schema: 'haiz-note/1',
    createdAt: now,
    image: size ? { w: size[0], h: size[1] } : null,
    engine: { ocr, pipeline: PIPELINE_VERSION },
    subject: O.subject, chapter: O.chapter,
    blocks, knowledge: O.knowledge, supplied: O.supplied, review: O.review,
    objects: O.objects, function: O.function, toCheck: O.toCheck,
    level,
  };
}

function unionQuad(quads) {
  const xs = quads.flat().map((p) => p[0]), ys = quads.flat().map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (quads.length === 1) return quads[0];
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}
