import type { BlastCaller, DownstreamImpact, PrBlastRadius } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { KNOWN_REASONS } from "./constants";

export type CardState = "loading" | "error" | "unavailable" | "noSymbols" | "noDownstream" | "data";

/** Which of the card's mutually exclusive views to show (checked in this order). */
export function cardState(
  query: { isLoading: boolean; isError: boolean },
  data: PrBlastRadius | undefined,
): { state: CardState } {
  if (query.isLoading) return { state: "loading" };
  if (query.isError || !data) return { state: "error" };
  if (data.changed_symbols.length === 0) return { state: data.degraded ? "unavailable" : "noSymbols" };
  if (data.downstream.length === 0) return { state: "noDownstream" };
  return { state: "data" };
}

/** GitHub blob link to the caller line; pinned to the indexed commit (the line numbers come from it). */
export function callerHref(
  repoFullName: string | null,
  indexedSha: string | null,
  headSha: string,
  caller: Pick<BlastCaller, "file" | "line">,
): string | null {
  if (!repoFullName) return null;
  return githubBlobUrl(repoFullName, indexedSha || headSha, caller.file, caller.line);
}

/** `name()` for callables, bare `name` otherwise. */
export function symbolLabel(name: string, kind: string): string {
  return kind === "function" || kind === "method" ? `${name}()` : name;
}

/** i18n key suffix for a reason code; unknown codes fall back to `no_data`. */
export function reasonKey(reason: string | null): string {
  return (KNOWN_REASONS as readonly string[]).includes(reason ?? "") ? (reason as string) : "no_data";
}

export function isCapped(group: Pick<DownstreamImpact, "callers">, max: number): boolean {
  return max > 0 && group.callers.length >= max;
}

export interface IndexMarker {
  updatedAt: string;
  lastIndexedSha: string;
}

/** True once the index row differs from the one captured when Resync was clicked (no baseline: never). */
export function resyncSettled(before: IndexMarker | null | undefined, now: IndexMarker | null | undefined): boolean {
  if (!now || !before) return false;
  return before.updatedAt !== now.updatedAt || before.lastIndexedSha !== now.lastIndexedSha;
}
