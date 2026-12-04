import type { Graph } from "../fusion/types";
import type { SegmentPlan } from "./segment-routing.mjs";

export function attachActionEvidence(raw: string, frame: Graph, owner: number, proposals: SegmentPlan[]): Graph;
