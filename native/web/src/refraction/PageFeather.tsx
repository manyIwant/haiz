import { useLayoutEffect, useRef } from "react";

// The sentinel lives in the existing bottom padding. Only the last 120px
// change opacity, including after async content / type size changes.
export function PageFeather() {
  const end = useRef<HTMLSpanElement>(null);
  const veil = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const target = end.current;
    const layer = veil.current;
    if (!target || !layer) return;
    const observer = new IntersectionObserver(([entry]) => {
      layer.style.opacity = String(1 - entry.intersectionRatio);
    }, { threshold: Array.from({ length: 41 }, (_, i) => i / 40) });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  return <>
    <span aria-hidden ref={end} className="rf-end" />
    <span aria-hidden ref={veil} className="rf-feather" />
  </>;
}
