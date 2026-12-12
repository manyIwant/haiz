import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  GlassButton as Button,
  GlassActionButton,
  GlassTabs,
  GlassBadge,
  GlassCard,
  GlassSlideToConfirm,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassCounter,
} from "./components/liquid-glass";
import { RangeSlider } from "./components/liquid-glass/controls/RangeSlider";
import { Switch } from "./components/liquid-glass/controls/Switch";
import { Checkbox } from "./components/liquid-glass/controls/Checkbox";
import { GlassSelect } from "./components/liquid-glass/glass-select";
import * as D from "./components/liquid-glass/glass-dropdown-menu";
import * as P from "./components/liquid-glass/glass-popover";
import * as M from "./components/liquid-glass/glass-menu";
import * as A from "./components/liquid-glass/glass-accordion";
import * as G from "./components/liquid-glass/glass-dialog";
import * as C from "./components/liquid-glass/glass-carousel";
import { GlassSearch } from "./components/liquid-glass/glass-search";
import { GlassInput } from "./components/liquid-glass/glass-input";
import { GlassDateReel } from "./components/liquid-glass/glass-date-reel";
import { GlassToaster, toast } from "./components/liquid-glass/glass-toast";
import { sweepPage } from "./components/liquid-glass/glass-sweep";
import "./glass.css";
import "./bench-glass.css";
const options = ["晨读", "午休", "晚修"].map((label) => ({
  value: label,
  label,
}));
function Bench() {
  const [v, set] = useState("晨读"),
    [dark, toggle] = useState(false),
    [live, play] = useState(
      !matchMedia("(prefers-reduced-motion:reduce)").matches,
    ),
    [n, change] = useState(42),
    [fps, rate] = useState(0),
    [word, type] = useState("");
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    let id,
      start = performance.now(),
      count = 0;
    function frame(t) {
      count++;
      if (t - start > 1000) {
        rate(Math.round((count * 1000) / (t - start)));
        start = t;
        count = 0;
      }
      id = requestAnimationFrame(frame);
    }
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, []);
  function turn() {
    const change = () => toggle(!dark);
    if (
      !sweepPage({
        at: { x: innerWidth / 2, y: 100 },
        work: Promise.resolve(),
        change,
      })
    )
      change();
  }
  return (
    <main>
      <div
        className="lines"
        style={{ animationPlayState: live ? "running" : "paused" }}
      />
      <a href="./index.html#/me">‹ 返回 HAIZ</a>
      <small>HAIZ　/　REFRACTION　　　 {fps} FPS</small>
      <h1>光学试验台</h1>
      <section>
        <Switch label="动态底图" checked={live} onChange={play} />
        <Button onClick={turn}>波前换色</Button>
      </section>
      <GlassCard live={live} className="p-5 rounded-3xl">
        <section>
          <GlassBadge>{v}</GlassBadge>
          <GlassCounter value={n} /> 分钟
        </section>
      </GlassCard>
      <GlassTabs
        aria-label="时段"
        options={options}
        value={v}
        onValueChange={set}
      />
      <section>
        <GlassButtonGroup aria-label="分钟">
          <GlassButtonGroupItem
            aria-label="减"
            onClick={() => change(Math.max(0, n - 1))}
          >
            −
          </GlassButtonGroupItem>
          <GlassButtonGroupItem
            aria-label="加"
            onClick={() => change(Math.min(90, n + 1))}
          >
            ＋
          </GlassButtonGroupItem>
        </GlassButtonGroup>
        <GlassActionButton
          onAction={async () =>
            localStorage.setItem(
              "refraction.test",
              JSON.stringify({ v, n, word }),
            )
          }
          pendingLabel="写入中"
          successLabel="已保存"
          resetAfter={1800}
        >
          保存样本
        </GlassActionButton>
      </section>
      <RangeSlider label="时长" value={n} max={90} onChange={change} />
      <GlassSlideToConfirm
        onConfirm={async () => {
          localStorage.removeItem("refraction.test");
          change(42);
          type("");
          toast.success("已复位");
        }}
        pendingLabel="复位中"
        successLabel="完成"
      >
        滑动清空样本
      </GlassSlideToConfirm>
      <GlassSelect
        label="时段"
        value={v}
        options={options}
        onValueChange={(x) => x && set(x)}
      />
      <Checkbox label="深色背景" checked={dark} onChange={toggle} />
      <section>
        <D.GlassDropdownMenu>
          <D.GlassDropdownMenuTrigger>时长</D.GlassDropdownMenuTrigger>
          <D.GlassDropdownMenuContent>
            {[15, 30, 45].map((x) => (
              <D.GlassDropdownMenuItem key={x} onSelect={() => change(x)}>
                {x} 分钟
              </D.GlassDropdownMenuItem>
            ))}
          </D.GlassDropdownMenuContent>
        </D.GlassDropdownMenu>
        <P.GlassPopover>
          <P.GlassPopoverTrigger>检查</P.GlassPopoverTrigger>
          <P.GlassPopoverContent>
            <P.GlassPopoverTitle>
              {v} · {n} 分钟
            </P.GlassPopoverTitle>
            <P.GlassPopoverClose>收起</P.GlassPopoverClose>
          </P.GlassPopoverContent>
        </P.GlassPopover>
        <M.GlassMenu>
          <M.GlassMenuTrigger>背景</M.GlassMenuTrigger>
          <M.GlassMenuContent>
            <M.GlassMenuItem onSelect={turn}>反转明暗</M.GlassMenuItem>
            <M.GlassMenuItem onSelect={() => play(!live)}>
              切换运动
            </M.GlassMenuItem>
          </M.GlassMenuContent>
        </M.GlassMenu>
      </section>
      <GlassSearch
        label="检索"
        placeholder="搜索晨读、午休或晚修"
        layers={[{ value: "time", label: "时段", items: options, icon: "时" }]}
        onAction={(x) => {
          set(x.value);
          toast(x.label);
        }}
      />
      <GlassInput
        value={word}
        onValueChange={type}
        placeholder="样本名称"
        aria-label="名称"
      />
      <G.GlassDialog>
        <G.GlassDialogTrigger>查看样本</G.GlassDialogTrigger>
        <G.GlassDialogContent>
          <G.GlassDialogTitle>{word || v}</G.GlassDialogTitle>
          <G.GlassDialogDescription>{n} 分钟</G.GlassDialogDescription>
          <G.GlassDialogFooter>
            <G.GlassDialogClose>关闭</G.GlassDialogClose>
          </G.GlassDialogFooter>
        </G.GlassDialogContent>
      </G.GlassDialog>
      <GlassDateReel locale="zh-CN" aria-label="日期" />
      <A.GlassAccordion variant="tiles">
        {options.map((o) => (
          <A.GlassAccordionItem key={o.value} value={o.value}>
            <A.GlassAccordionTrigger>{o.label}</A.GlassAccordionTrigger>
            <A.GlassAccordionContent>
              <Button onClick={() => set(o.value)}>设为当前时段</Button>
            </A.GlassAccordionContent>
          </A.GlassAccordionItem>
        ))}
      </A.GlassAccordion>
      <C.GlassCarousel aria-label="时段">
        <C.GlassCarouselSlides>
          {options.map((o) => (
            <C.GlassCarouselItem key={o.value}>
              <h1>{o.label}</h1>
            </C.GlassCarouselItem>
          ))}
        </C.GlassCarouselSlides>
        <C.GlassCarouselControls />
      </C.GlassCarousel>
      <GlassToaster />
    </main>
  );
}
createRoot(document.getElementById("root")).render(<Bench />);
