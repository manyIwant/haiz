// HAIZ visual-002 · asset registry (the lab and the direction samples read from here)
import leaf from "./leaf.js";
import branch from "./branch.js";
import drupe from "./drupe.js";
import paving from "./stone.js";
import inkstone from "./inkstone.js";
import seal from "./seal.js";
import taihu from "./taihu.js";
import { sheet, carbon, fold } from "./paper.js";

export const DIRS = [
  { id: "A", name: "叶脉", color: "#2f5a26" },
  { id: "B", name: "石与墨", color: "#2a2b28" },
  { id: "C", name: "答题卡", color: "#d8484e" },
];
export const REGISTRY = [leaf, branch, drupe, paving, inkstone, seal, taihu, sheet, carbon, fold];
