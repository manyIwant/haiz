// 由 data/cases.js 生成 RESEARCH.md（研究档案的纯文本版）。用法：node tools/report.mjs
import { writeFileSync } from "node:fs";
const { CASES, RESOURCES, SELF } = await import(new URL("../data/cases.js", import.meta.url));
const F = [["motion", "动效与交互过程"], ["best", "最好的想法"], ["composition", "构图"], ["assets", "原创资产"], ["rules", "动效规则"], ["business", "与业务的关系"], ["transfer", "可以迁移给 HAIZ 的"], ["avoid", "不该模仿的"]];
let md = `# HAIZ APP · 参考研究档案\n\n> 2026-12-05。由 \`data/cases.js\` 生成，可浏览版见 \`index.html\`。截图与帧条只供内部研究，版权归原作者。\n\n`;
CASES.forEach((c, i) => {
  md += `## ${String(i + 1).padStart(2, "0")} ${c.name}\n\n`;
  md += `- **网址**：${c.url}${(c.also || []).map((u) => `、${u}`).join("")}\n- **研究方法**：${c.method}\n- **关键截图**：${c.shots.map((s) => `[${s}](refs/${s}.jpg)`).join("、")}\n`;
  for (const [k, l] of F) md += `- **${l}**：${c[k]}\n`;
  md += `\n`;
});
md += `## 扩展资源\n\n| 资源 | 实际情况 |\n|---|---|\n` + RESOURCES.map((r) => `| [${r.name}](${r.url}) | ${r.note} |`).join("\n") + `\n\n`;
md += `## HAIZ 自身\n\n` + SELF.map((s) => `### ${s.name}\n\n- **方法**：${s.method}\n- **保留**：${s.keep}\n- **问题**：${s.problem}\n`).join("\n");
writeFileSync(new URL("../RESEARCH.md", import.meta.url), md);
console.log("RESEARCH.md", md.length);
