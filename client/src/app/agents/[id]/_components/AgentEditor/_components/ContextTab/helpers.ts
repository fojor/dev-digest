import type { ContextDocRow } from "@/components/context-doc-list";
import { LARGE_CONTEXT_TOKENS } from "./constants";

/** Tokens of every attached path (own + inherited) once; unknown sizes count 0. */
export function totalTokens(rows: ContextDocRow[]): number {
  const seen = new Set<string>();
  let sum = 0;
  for (const r of rows) {
    if (!r.attached || seen.has(r.path)) continue;
    seen.add(r.path);
    sum += r.tokens ?? 0;
  }
  return sum;
}

/** Warn only strictly above the threshold. */
export function isLargeContext(total: number): boolean {
  return total > LARGE_CONTEXT_TOKENS;
}

export function attachedCount(rows: ContextDocRow[]): number {
  return rows.filter((r) => r.attached).length;
}
