import type { Graph } from "../fusion/types";
import type { SourceTrust } from "../structure/decode";
import type { Span } from "../types";

type DirectiveModel = {minN: number; maxN: number; vocabulary: Record<string, number[]>; intercept: number; threshold: number};
export function classifyDirective(text: string, source: SourceTrust, frames: readonly Graph[], checkpoint: DirectiveModel):
  {p: number; threshold: number; blocked: boolean; evidence?: Span};
