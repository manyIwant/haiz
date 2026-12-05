/**
 * 下文 · 显影. Information on a screen that matters develops in order instead of popping in at
 * once: the main value first, then what it means, then the details — like a print in the tray.
 * Elements carry data-dev="0|1|2…"; the container plays once when it mounts (or when `play`
 * changes). Only opacity and a small blur change, both compositor-friendly; nothing moves, so the
 * layout is final from the first frame and nothing waits for the animation to be usable.
 */
import { useLayoutEffect, useRef, type ReactNode, type CSSProperties } from "react";
import { clock } from "../kernel/motion";

export function Develop({ children, className, play, style, as = "div" }: { children: ReactNode; className?: string; play?: unknown; style?: CSSProperties; as?: "div" | "section" | "header" }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || clock.intensity < 0.04) return;
    el.classList.remove("dev-in");
    void el.offsetWidth;
    el.classList.add("dev-in");
  }, [play]);
  const Tag = as as any;
  return <Tag ref={ref} className={"dev" + (className ? " " + className : "")} style={style}>{children}</Tag>;
}
