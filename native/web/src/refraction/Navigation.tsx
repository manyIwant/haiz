import { useRef, useEffect } from "react";
import { GlassSearch } from "@/components/liquid-glass/glass-search";
import { GlassToaster, toast } from "@/components/liquid-glass/glass-toast";
import { Icon } from "../ui/controls";
import { allCommands } from "../app/commands";
import { useStore, setState } from "../app/store";

export function Finder() {
  const commands = allCommands();
  const known = new Set(commands.map((c) => c.id));
  const items = useStore((s) => s.items);
  for (const item of items)
    if (item.status === "active" && !known.has("t:" + item.id))
      commands.push({
        id: "item:" + item.id,
        title: item.title,
        keys: item.subject || "",
        icon: "plus",
        group: "内容",
        meta: "待办",
        run: () => setState({ inspector: { kind: "item", id: item.id } }),
      });
  return (
    <GlassSearch
      className="w-full"
      label="搜索"
      placeholder="搜索课程、笔记或操作"
      layers={["内容", "跳转", "操作"].map((group) => ({
        value: group,
        label: group,
        icon: <Icon kind="lens" />,
        items: commands
          .filter((c) => c.group === group)
          .map((c) => ({
            value: c.id,
            label: c.title,
            description: c.meta,
            keywords: c.keys.split(" "),
          })),
      }))}
      onAction={(x) => {
        setState({ searchOpen: false });
        commands.find((c) => c.id === x.value)?.run();
      }}
    />
  );
}
export function Toasts({ phone }: { phone?: boolean }) {
  const messages = useStore((s) => s.toasts);
  const seen = useRef(0);
  useEffect(() => {
    for (const t of messages)
      if (t.id > seen.current) {
        seen.current = t.id;
        toast(t.text);
      }
  }, [messages]);
  return <GlassToaster side="top" title="提示" />;
}
