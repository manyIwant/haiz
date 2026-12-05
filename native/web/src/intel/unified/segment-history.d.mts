import type { KnownEvent } from "../types";
import type { SourceTrust } from "../structure/decode";
import type { Graph, Output } from "../fusion/types";

type HistoryRow = { text: string; sender: SourceTrust; channel?: string; events?: KnownEvent[] };

export function historyEvidence(row: HistoryRow, frame: Graph): "unchanged" | "unverified" | "named" | "explicit-reference";
export function verifyHistory(row: HistoryRow, output: Output, allowReference?: boolean): Output;
export function realignHistory(row: HistoryRow, output: Output, onlyLiteralConflict?: boolean): Output;
