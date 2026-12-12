import { Finder } from "../refraction/Navigation";
import {
  GlassPopover,
  GlassPopoverTrigger,
  GlassPopoverContent,
} from "@/components/liquid-glass/glass-popover";
import {
  GlassMenu,
  GlassMenuTrigger,
  GlassMenuContent,
  GlassMenuItem,
  GlassMenuCheckboxItem,
} from "@/components/liquid-glass/glass-menu";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRoute, go, TITLES, CAMPUS_SUBS } from "../app/router";
import { useStore, setState, readAll, readNotice, isDark } from "../app/store";
import { ThemeToggle } from "./ThemeToggle";

export function Toolbar() {
  const route = useRoute();
  const role = useStore((s) => s.role);
  const unread = useStore((s) => s.notices.filter((n) => n.unread).length);
  const [open, show] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") ||
        (e.key === "/" && !(e.target as Element).closest("input,textarea"))
      ) {
        e.preventDefault();
        box.current?.querySelector("input")?.focus();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <header className="bar rf-bar">
      <b>
        {TITLES[route.page]}{" "}
        {route.page === "campus" && (CAMPUS_SUBS[route.sub] || "公告")}
      </b>
      <div ref={box} className="rf-bar-search">
        <Finder />
      </div>
      <GlassPopover open={open} onOpenChange={show}>
        <GlassPopoverTrigger>通知 {unread || ""}</GlassPopoverTrigger>
        <GlassPopoverContent over="edge" align="end">
          <div style={{ position: "relative", height: 380 }}>
            <BellPanel onClose={() => show(false)} />
          </div>
        </GlassPopoverContent>
      </GlassPopover>
      <ThemeToggle />
      <GlassMenu>
        <GlassMenuTrigger>
          {role === "teacher" ? "教师" : "账户"}
        </GlassMenuTrigger>
        <GlassMenuContent align="end">
          <GlassMenuItem onSelect={() => go("me")}>
            我的主页与设置
          </GlassMenuItem>
          <GlassMenuCheckboxItem
            value="teacher"
            checked={role === "teacher"}
            onCheckedChange={(v) => {
              setState({ role: v ? "teacher" : "student" });
              go(v ? "teacher" : "today");
            }}
          >
            教师身份（演示）
          </GlassMenuCheckboxItem>
          <GlassMenuItem onSelect={() => setState({ wallOpen: true })}>
            切换身份
          </GlassMenuItem>
        </GlassMenuContent>
      </GlassMenu>
    </header>
  );
}
function BellPanel({ onClose }: { onClose: () => void }) {
  const notices = useStore((s) => s.notices);
  return (
    <div className="pop">
      <div className="pop-h grow-r">
        <b>通知</b>
        <button type="button" className="pop-a" onClick={readAll}>
          全部已读
        </button>
      </div>
      <ul className="pop-list">
        {notices.slice(0, 5).map((n, i) => (
          <li key={n.id} className="grow-r" style={{ ["--i" as any]: i + 1 }}>
            <button
              type="button"
              className={"pop-row" + (n.unread ? " is-unread" : "")}
              onClick={(e) => {
                readNotice(n.id);
                go("campus/notice");
                setState({
                  inspector: {
                    kind: "notice",
                    id: n.id,
                    from: e.currentTarget.getBoundingClientRect(),
                  },
                });
                onClose();
              }}
            >
              <i className="pop-dot" />
              <span className="pop-t">{n.title}</span>
              <span className="pop-m">
                {n.from} · {n.time}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="pop-f grow-r" style={{ ["--i" as any]: 7 }}>
        <span className="demo-tag">演示</span>
        <button
          type="button"
          className="pop-a"
          onClick={() => {
            go("campus/notice");
            onClose();
          }}
        >
          查看全部公告
        </button>
      </div>
    </div>
  );
}
