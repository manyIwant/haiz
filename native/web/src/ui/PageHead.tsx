import type { ReactNode } from "react";

/**
 * 下文 · a page head says what the page is and, at most, one line of real information
 * (a class, a week, a count). No slogans, no English eyebrows, no explanation of why the page exists.
 */
export function PageHead({ kicker, title, sub, aside }: { kicker?: ReactNode; title: ReactNode; sub?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="phead" data-rv>
      <div className="phead-l">
        {kicker && <div className="t-kicker">{kicker}</div>}
        <h1 className="t-display">{title}</h1>
        {sub && <p className="phead-sub">{sub}</p>}
      </div>
      {aside && <div className="phead-r">{aside}</div>}
    </header>
  );
}
