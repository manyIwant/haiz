import type { Graph, Output } from "../fusion/types";
import type { SourceTrust } from "../structure/decode";

export type SegmentPlan = {score: number; frames: Graph[]; starts: number[]};
export type SegmentEdit = {type: "plan" | "recover" | "add" | "split" | "suppress" | "splice"; index: number | null;
  frames: Graph[]; ranks: number[]; allowed: boolean; features: Record<string, number>};
export type EditModel = {threshold: number; intercept: number; weights: Record<string, number>};
export function editCandidates(row: {text: string; sender: SourceTrust}, base: Output, fast: Output, plans: SegmentPlan[], splice?: boolean | "protect-attachments"): SegmentEdit[];
export function changed(base: Output, edit: SegmentEdit): Output;
export function selectEdit(edits: SegmentEdit[], model: EditModel, threshold?: number): {selected: number; scores: number[]};
