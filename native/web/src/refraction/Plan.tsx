import { useEffect, useState } from "react";
import { GlassButton, GlassTabs } from "@/components/liquid-glass";
import {
  GlassPopover,
  GlassPopoverTrigger,
  GlassPopoverContent,
  GlassPopoverTitle,
  GlassPopoverClose,
} from "@/components/liquid-glass/glass-popover";
import {
  GlassDropdownMenu,
  GlassDropdownMenuTrigger,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
} from "@/components/liquid-glass/glass-dropdown-menu";
import { GlassDateReel } from "@/components/liquid-glass/glass-date-reel";
import { GlassInput } from "@/components/liquid-glass/glass-input";
import { go } from "../app/router";
import { addTask, toast } from "../app/store";
import { now } from "../app/time";
function localTime() {
  const d = now();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function Plan() {
  const [open, show] = useState(false),
    [v, type] = useState(""),
    [mode, pick] = useState("随记"),
    [date, spin] = useState(localTime);
  useEffect(() => {
    const f = () => show(true);
    window.addEventListener("haiz:quickadd", f);
    return () => window.removeEventListener("haiz:quickadd", f);
  }, []);
  function save() {
    if (!v.trim()) return;
    addTask(
      v.trim(),
      "日常",
      mode === "随记"
        ? undefined
        : {
            start: date,
            end: null,
            precision: "minute",
            deadline: true,
            label: date.replace("T", " "),
          },
    );
    type("");
    show(false);
    toast("已加入待办");
  }
  return (
    <div className="rf-tools">
      <GlassPopover open={open} onOpenChange={show}>
        <GlassPopoverTrigger>＋ 新增</GlassPopoverTrigger>
        <GlassPopoverContent className="rf-plan" over="edge" align="start">
          <GlassPopoverTitle>记一件事</GlassPopoverTitle>
          <GlassInput
            placeholder="待办内容"
            aria-label="添加待办"
            value={v}
            onValueChange={type}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) save();
            }}
          />
          <GlassTabs
            aria-label="时间"
            options={["随记", "截止时间"].map((value) => ({
              value,
              label: value,
            }))}
            value={mode}
            onValueChange={pick}
          />
          {mode !== "随记" && (
            <GlassDateReel
              aria-label="截止时间"
              locale="zh-CN"
              hourCycle={24}
              value={date}
              onValueChange={(x) => x && spin(x)}
            />
          )}
          <div className="rf-between">
            <GlassPopoverClose>收起</GlassPopoverClose>
            <GlassButton
              material="tinted"
              className="bg-[#146552] text-white"
              disabled={!v.trim()}
              onClick={save}
            >
              加入待办
            </GlassButton>
          </div>
        </GlassPopoverContent>
      </GlassPopover>
      <GlassButton onClick={() => go("schedule")}>课表</GlassButton>
      <GlassDropdownMenu>
        <GlassDropdownMenuTrigger>更多</GlassDropdownMenuTrigger>
        <GlassDropdownMenuContent>
          {[
            ["inbox", "收取通知"],
            ["post", "信箱"],
            ["class", "班级"],
            ["focus", "专注"],
            ["growth", "成长记录"],
          ].map(([id, label]) => (
            <GlassDropdownMenuItem key={id} onSelect={() => go(id)}>
              {label}
            </GlassDropdownMenuItem>
          ))}
        </GlassDropdownMenuContent>
      </GlassDropdownMenu>
    </div>
  );
}
