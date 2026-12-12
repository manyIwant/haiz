import { GlassButton, GlassTabs } from "@/components/liquid-glass";
import { GlassInput } from "@/components/liquid-glass/glass-input";
import { GlassSelect } from "@/components/liquid-glass/glass-select";
import { Checkbox } from "@/components/liquid-glass/controls/Checkbox";
import { Switch as GlassSwitch } from "@/components/liquid-glass/controls/Switch";
import { RangeSlider } from "@/components/liquid-glass/controls/RangeSlider";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from "react";
import {
  clock,
  spring,
  stepS,
  settle,
  SP,
  clamp,
  type Spring,
} from "../kernel/motion";
import { useTick } from "../kernel/react";
import { mountIcon, type IconKind, type KineticIcon } from "../icons/kinetic";

/* ---------------- Icon ---------------- */
export function Icon({
  kind,
  size = 22,
  active = false,
  variant,
  lean,
  className,
  hoverHost = true,
  ping,
}: {
  kind: IconKind;
  size?: number;
  active?: boolean;
  variant?: number;
  lean?: number;
  className?: string;
  hoverHost?: boolean;
  ping?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const ic = useRef<KineticIcon | null>(null);
  useLayoutEffect(() => {
    const i = mountIcon(ref.current!, kind, size);
    ic.current = i;
    i.setActive(active);
    if (variant !== undefined) i.setVariant(variant);
    // the nearest interactive ancestor drives the icon's pass state (Muse: change before the click)
    const host = hoverHost
      ? (ref.current!.closest("button, a, [data-hover]") as HTMLElement | null)
      : null;
    let lx = 0;
    const enter = (e: PointerEvent) => {
      if (e.pointerType !== "touch") i.setHover(true, (e.clientX - lx) / 12);
    };
    const leave = (e: PointerEvent) => i.setHover(false, (e.clientX - lx) / 30);
    const move = (e: PointerEvent) => {
      lx = e.clientX;
    };
    const down = () => i.setPress(true);
    const up = () => i.setPress(false);
    const fin = () => {
      if (host?.matches(":focus-visible")) i.setHover(true, 0);
    };
    const fout = () => i.setHover(false, 0);
    if (host) {
      host.addEventListener("pointerenter", enter);
      host.addEventListener("pointerleave", leave);
      host.addEventListener("pointermove", move);
      host.addEventListener("pointerdown", down);
      window.addEventListener("pointerup", up);
      host.addEventListener("focus", fin);
      host.addEventListener("blur", fout);
    }
    return () => {
      i.destroy();
      if (host) {
        host.removeEventListener("pointerenter", enter);
        host.removeEventListener("pointerleave", leave);
        host.removeEventListener("pointermove", move);
        host.removeEventListener("pointerdown", down);
        window.removeEventListener("pointerup", up);
        host.removeEventListener("focus", fin);
        host.removeEventListener("blur", fout);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, size]);
  useEffect(() => {
    ic.current?.setActive(active);
  }, [active]);
  useEffect(() => {
    if (variant !== undefined) ic.current?.setVariant(variant);
  }, [variant]);
  useEffect(() => {
    if (lean !== undefined) ic.current?.setLean(lean);
  }, [lean]);
  // a count that rises (a new notice) knocks the icon once; falling counts stay quiet
  const lastPing = useRef(ping);
  useEffect(() => {
    if (
      ping !== undefined &&
      lastPing.current !== undefined &&
      ping > lastPing.current
    )
      ic.current?.impulse(1.2);
    lastPing.current = ping;
  }, [ping]);
  return (
    <span
      ref={ref}
      className={"ico" + (className ? " " + className : "")}
      style={{ width: size, height: size }}
    />
  );
}

export const Demo = ({ children = "演示" }: { children?: ReactNode }) => (
  <span className="demo-tag">{children}</span>
);

/* ---------------- Button ---------------- */
export function Button({
  children,
  icon,
  kind = "sec",
  size = "md",
  onClick,
  type = "button",
  disabled,
  className,
  style,
  title,
}: {
  children?: ReactNode;
  icon?: IconKind;
  kind?: "pri" | "sec" | "ghost" | "line";
  size?: "sm" | "md" | "lg";
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
  type?: "button" | "submit";
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  title?: string;
}) {
  return (
    <GlassButton
      disabled={disabled}
      type={type}
      style={style}
      size={size}
      title={title}
      aria-label={title}
      onClick={onClick}
      material={kind === "pri" ? "tinted" : "clear"}
      className={
        (kind === "pri" ? "bg-[#116653] text-white " : "") + (className || "")
      }
      icon={icon ? <Icon kind={icon} /> : undefined}
    >
      {children}
    </GlassButton>
  );
}

/* ---------------- Switch ---------------- */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <span className="rf-toggle">
      <GlassSwitch
        checked={checked}
        disabled={disabled}
        label={label || "切换"}
        onChange={onChange}
        color="#147760"
      />
    </span>
  );
}

/* ---------------- Slider ---------------- */
export function Slider({
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.01,
  label,
  format = (v) => v.toFixed(2),
  width,
  tint,
  backdrop,
  onGrab,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  format?: (v: number) => string;
  width?: number;
  /** 006: a colour carried by the thumb (the 榄仁's leaf of this month), and a layer drawn under the datum */
  tint?: string;
  backdrop?: ReactNode;
  onGrab?: (on: boolean) => void;
}) {
  return (
    <div
      style={{ width: width ?? "100%", minWidth: 0 }}
      onPointerDownCapture={() => onGrab?.(true)}
      onLostPointerCapture={() => onGrab?.(false)}
      onPointerUp={() => onGrab?.(false)}
      onPointerCancel={() => onGrab?.(false)}
    >
      {backdrop}
      <div className="rf-between">
        <span>{label}</span>
        <output>{format(value)}</output>
      </div>
      <RangeSlider
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={onChange}
        label=""
        showValue={false}
        color={tint || "#147760"}
        startIcon="none"
        endIcon="none"
      />
    </div>
  );
}

/* ---------------- Segmented ---------------- */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
  label,
}: {
  value: T;
  options: { id: T; label: ReactNode }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
  label?: string;
}) {
  return (
    <div className="rf-scroll">
      <GlassTabs
        className="rf-tabs"
        aria-label={label || "切换视图"}
        value={value}
        onValueChange={onChange}
        size={size}
        options={options.map((o) => ({ value: o.id, label: o.label }))}
      />
    </div>
  );
}

/* ---------------- Field ---------------- */
export function Field({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  hint,
  onEnter,
  autoFocus,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  hint?: ReactNode;
  onEnter?: () => void;
  autoFocus?: boolean;
}) {
  return (
    <div className="fld">
      {label && <span className="fld-l">{label}</span>}
      {multiline ? (
        <textarea
          aria-label={label || placeholder}
          className="fld-in"
          value={value}
          placeholder={placeholder}
          rows={3}
          onChange={(e) => onChange(e.target.value)}
          autoFocus={autoFocus}
        />
      ) : (
        <GlassInput
          aria-label={label || placeholder || "输入"}
          clearLabel="清空"
          value={value}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onValueChange={onChange}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) onEnter?.();
          }}
        />
      )}
      {hint && <span className="fld-h">{hint}</span>}
    </div>
  );
}

/* ---------------- Check ---------------- */
export function Check({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label?: string;
}) {
  return (
    <span className="rf-toggle" onClick={(e) => e.stopPropagation()}>
      <Checkbox
        checked={checked}
        label={label || "完成"}
        onChange={onChange}
        color="#147760"
      />
    </span>
  );
}

/* ---------------- Chip ---------------- */
export const Chip = ({
  on,
  children,
  onClick,
}: {
  on?: boolean;
  children: ReactNode;
  onClick?: () => void;
}) => (
  <button
    type="button"
    className={"chip" + (on ? " is-on" : "")}
    aria-pressed={!!on}
    onClick={onClick}
  >
    {children}
  </button>
);

/* ---------------- Select ---------------- */
export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  width = 200,
}: {
  value: T;
  options: { id: T; label: string; meta?: string }[];
  onChange: (v: T) => void;
  label?: string;
  width?: number;
}) {
  return (
    <div style={{ width, maxWidth: "100%" }}>
      <GlassSelect
        className="!w-full"
        label={label || "选择"}
        value={value}
        onValueChange={(v) => {
          if (v !== null) onChange(v as T);
        }}
        options={options.map((o) => ({
          value: o.id,
          label: o.label + (o.meta ? " · " + o.meta : ""),
        }))}
      />
    </div>
  );
}

/* ---------------- WeekPicker ---------------- */
export function WeekPicker({
  value,
  onChange,
  labels,
}: {
  value: number;
  onChange: (i: number) => void;
  labels: { top: string; bottom: string; mark?: boolean }[];
}) {
  return (
    <Segmented<string>
      value={String(value)}
      onChange={(v) => onChange(+v)}
      label="选择日期"
      options={labels.map((l, i) => ({
        id: String(i),
        label: (
          <span className="wk-o">
            <span className="wk-t">{l.top}</span>
            <span className="wk-b t-num">{l.bottom}</span>
            {l.mark && <i className="wk-mark" />}
          </span>
        ),
      }))}
    />
  );
}

/* ---------------- yielding list: rows glide to their new places (FLIP on springs) ---------------- */
export function useFlip(container: React.RefObject<HTMLElement>, keys: string) {
  const prev = useRef(new Map<string, number>());
  const springs = useRef(new Map<string, Spring>());
  useLayoutEffect(() => {
    const el = container.current;
    if (!el) return;
    const rows = [...el.querySelectorAll<HTMLElement>("[data-flip]")];
    const now = new Map<string, number>();
    for (const r of rows) {
      r.style.transform = "";
      const k = r.dataset.flip!;
      const top = r.offsetTop;
      now.set(k, top);
      const was = prev.current.get(k);
      let s = springs.current.get(k);
      if (!s) {
        s = spring(0, SP.lift);
        springs.current.set(k, s);
      }
      if (was !== undefined && was !== top) {
        s.x += was - top;
        s.t = 0;
      }
    }
    prev.current = now;
    clock.wake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);
  useTick((dt) => {
    const el = container.current;
    if (!el) return false;
    let moving = false;
    for (const r of el.querySelectorAll<HTMLElement>("[data-flip]")) {
      const s = springs.current.get(r.dataset.flip!);
      if (!s) continue;
      if (stepS(s, dt)) moving = true;
      r.style.transform =
        Math.abs(s.x) > 0.05 ? `translateY(${s.x.toFixed(2)}px)` : "";
    }
    return moving;
  });
}
