import type { EvalRun } from "@devdigest/shared";

/** Model that served the run: the agent's own, or the host agent's for a skill run. */
export function runModel(run: Pick<EvalRun, "config">): string {
  return run.config.kind === "agent" ? run.config.model : run.config.host_agent.model;
}

/** Only completed full runs are aggregated and comparable (AC-39, AC-52). */
export function isComparable(run: Pick<EvalRun, "scope" | "status">): boolean {
  return run.scope === "full" && run.status === "completed";
}

/** Exactly two completed full runs of the same owner (AC-39). */
export function canCompare(selected: readonly EvalRun[]): boolean {
  if (selected.length !== 2) return false;
  const [a, b] = selected as [EvalRun, EvalRun];
  return isComparable(a) && isComparable(b) && a.owner_kind === b.owner_kind && a.owner_id === b.owner_id;
}

/** [base, head]: the older run first (AC-37). */
export function orderForCompare(a: EvalRun, b: EvalRun): [EvalRun, EvalRun] {
  return Date.parse(a.started_at) <= Date.parse(b.started_at) ? [a, b] : [b, a];
}

export function toggleId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/** "2026-05-29 09:14" (UTC) — stable across locales and time zones. */
export function formatRanAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(0, 16).replace("T", " ");
}

/** "850 ms", "12.4 s", "3m 05s"; null → "—". */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, "0")}s`;
}
