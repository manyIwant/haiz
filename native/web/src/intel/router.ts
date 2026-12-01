/**
 * 自动分流 · most notices never need a model. Core answers what is plain; Lite (extraction)
 * helps when Core sees a task-shaped message but cannot pin its parts; Deep (a small language
 * model) is asked only for relations and ambiguity: changes it cannot place, conditions,
 * references across messages. The tiers are a fit to the device, not a paid level: with no model
 * installed everything still works, with fewer automatic fills.
 */
import type { Tier, Understanding } from "./types";

const COMPLEX = /(如果|若是|假如|除非|要么|或者|视情况|看情况|另行通知|待定|以.*为准|除了.*都|分别|各自|按组|单号|双号|轮流)/;
const TASKISH = /(交|完成|做|写|背|考|集合|参加|带|报名|填|准备|复习|预习|作业|通知|安排)/;

export function route(u: Understanding, source: "notice" | "paste" | "ocr" | "share" = "notice"): { wants: Tier; why: string[] } {
  const why: string[] = [];
  let deep = false, lite = false;
  if (u.irrelevant && TASKISH.test(u.text) && u.text.length > 14 && !/^(?:收到|好的|谢谢)/.test(u.text)) { lite = true; why.push("像通知但规则没有找到事项"); }
  if (u.irrelevant && !lite) return { wants: "core", why: ["无关消息，规则已过滤"] };
  if (source === "ocr") { lite = true; why.push("图片识别的文字，断句不可靠"); }
  const unmatched = u.changes.filter((c) => !c.match);
  if (unmatched.length) { deep = true; why.push(`${unmatched.length} 处变更找不到明确对应的原事项`); }
  if (COMPLEX.test(u.text)) { deep = true; why.push("含条件、例外或待定表达"); }
  if (u.items.length >= 4 && new Set(u.items.map((i) => i.audience?.value ?? "*")).size >= 3) { deep = true; why.push("多个事项分别面向不同对象"); }
  const weak = u.items.filter((i) => i.confidence < 0.65);
  if (weak.length) { lite = true; why.push(`${weak.length} 个事项把握不足`); }
  if (u.text.length > 160 && u.items.length <= 1) { lite = true; why.push("长通知只找到一个事项"); }
  if (u.unresolved.length) why.push(`${u.unresolved.length} 个校园用语需要你确认一次（词典解决，不交给模型）`);
  if (deep) return { wants: "deep", why };
  if (lite) return { wants: "lite", why };
  return { wants: "core", why: why.length ? why : ["规则已完整识别"] };
}
