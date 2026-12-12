import { useSyncExternalStore } from "react";
import { Switch } from "@/components/liquid-glass/controls/Switch";
import { isDark, setState, useStore } from "../app/store";
const scheme = matchMedia("(prefers-color-scheme:dark)");
function observe(f: () => void) {
  scheme.addEventListener("change", f);
  return () => scheme.removeEventListener("change", f);
}
export function ThemeToggle({
  size = "md",
  label = "深色外观",
}: {
  size?: "sm" | "md";
  label?: string;
}) {
  useStore((s) => s.theme);
  useSyncExternalStore(observe, () => scheme.matches);
  return (
    <span className="rf-toggle">
      <Switch
        size={size}
        label={label}
        checked={isDark()}
        onChange={(on) => setState({ theme: on ? "dark" : "light" })}
      />
    </span>
  );
}
