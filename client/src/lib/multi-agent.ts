/* multi-agent.ts — pure rules of the multi-agent review UI (no React).
   Shared by the PR-page picker, the configure page and the results page. */
import { ApiError } from "./api";
import type { AgentEstimate } from "@devdigest/shared";

/** Ids of the enabled agents — the default ticked set (AC5). */
export function defaultSelection(agents: ReadonlyArray<{ id: string; enabled: boolean }>): Set<string> {
  return new Set(agents.filter((a) => a.enabled).map((a) => a.id));
}

export function toggle(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function clearSelection(): Set<string> {
  return new Set();
}

export function selectAll(agents: ReadonlyArray<{ id: string }>): Set<string> {
  return new Set(agents.map((a) => a.id));
}

export function estimateFor(
  estimates: ReadonlyArray<AgentEstimate> | undefined,
  agentId: string,
): AgentEstimate | null {
  return estimates?.find((e) => e.agent_id === agentId) ?? null;
}

/** 8200 → "8.2s" */
export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

/** 0.06 → "$0.06" */
export function formatUsd(n: number): string {
  return `$${n.toFixed(2)}`;
}

/** Total of a selection: slowest known time, sum of known costs (AC11). */
export function totalEstimate(
  selected: ReadonlySet<string>,
  estimates: ReadonlyArray<AgentEstimate> | undefined,
): { timeMs: number | null; costUsd: number | null } {
  let timeMs: number | null = null;
  let costUsd: number | null = null;
  for (const id of selected) {
    const e = estimateFor(estimates, id);
    if (!e) continue;
    if (e.avg_duration_ms != null) timeMs = Math.max(timeMs ?? 0, e.avg_duration_ms);
    if (e.avg_cost_usd != null) costUsd = (costUsd ?? 0) + e.avg_cost_usd;
  }
  return { timeMs, costUsd };
}

/** `multi_agent_run_id` of a 409 `multi_agent_run_active` error, else null (AC37). */
export function activeRunIdFromError(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== "multi_agent_run_active") return null;
  const id = (err.details as { multi_agent_run_id?: unknown } | undefined)?.multi_agent_run_id;
  return typeof id === "string" ? id : null;
}

export function multiAgentResultsHref(repoId: string, runId: string): string {
  return `/repos/${repoId}/multi-agent/${runId}`;
}

/** Plain-text PR title cut at `max` characters (UT2). */
export function truncateTitle(title: string, max = 200): string {
  return title.length > max ? `${title.slice(0, max)}…` : title;
}
