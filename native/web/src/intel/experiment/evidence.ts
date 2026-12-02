// Mirror Core's normalizations while tracking the original UTF-16 source of each code unit.
export function cleanWithOffsets(raw: string) {
  let text = raw;
  let offsets = Array.from({ length: raw.length }, (_, s) => ({ s, e: s + 1 }));
  function replace(pattern: RegExp, replacement: string) {
    const next: typeof offsets = [];
    let pos = 0;
    text = text.replace(pattern, (match: string, s: number) => {
      for (let i = pos; i < s; i++) next.push(offsets[i]);
      if (replacement) next.push({ s: offsets[s].s, e: offsets[s + match.length - 1].e });
      pos = s + match.length;
      return replacement;
    });
    offsets = next.concat(offsets.slice(pos));
  }
  replace(/[\u200b-\u200d\ufeff]/g, "");
  replace(/\r\n?/g, "\n");
  replace(/[ \t　]+/g, " ");
  replace(/\n{2,}/g, "\n");
  const trimStart = text.length - text.trimStart().length;
  text = text.trim();
  offsets = offsets.slice(trimStart, trimStart + text.length);
  return {
    text,
    original(s: number, e: number) {
      if (s < 0 || s >= e || e > offsets.length) return undefined;
      const start = offsets[s].s, end = offsets[e - 1].e;
      return { s: start, e: end, text: raw.slice(start, end) };
    },
  };
}
