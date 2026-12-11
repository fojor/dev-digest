/* eval-format.ts — pure display rules for eval metrics, shared by every eval surface
   (dashboards, runs table, compare modal, case list). No React, no i18n: callers translate. */
import type { EvalRun, EvalRunStatus } from "@devdigest/shared";
import { formatCost } from "./format-cost";

/** Placeholder for a metric that has no data — never "0%" (AC-29, AC-30, AC-31). */
export const NO_VALUE = "—";

/** A 0..1 metric as a whole percent; null → "—". */
export function formatMetric(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return NO_VALUE;
  return `${Math.round(value * 100)}%`;
}

/** Signed delta in percentage points ("+5", "-3", "0"); null → "—". */
export function formatDeltaPoints(points: number | null | undefined): string {
  if (points == null || !Number.isFinite(points)) return NO_VALUE;
  const rounded = Math.round(points);
  if (rounded === 0) return "0";
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

/** Cost of a run; a partial cost (some cases have no pricing) gets a "≥" prefix (AC-35). */
export function formatEvalCost(cost: number | null | undefined, partial: boolean): string {
  const base = formatCost(cost);
  if (base === NO_VALUE) return base;
  return partial ? `≥ ${base}` : base;
}

type VersionedRun = Pick<EvalRun, "owner_kind" | "config_version" | "config">;

/**
 * Config version label: `vN` for agents, `sN` for skills. A `*` is appended when another run in
 * `comparedRuns` has the same version number but a different config fingerprint (the config
 * changed without a version bump, e.g. an unsaved draft run).
 */
export function configVersionLabel(run: VersionedRun, comparedRuns: readonly VersionedRun[] = []): string {
  const prefix = run.owner_kind === "skill" ? "s" : "v";
  const ambiguous = comparedRuns.some(
    (other) =>
      other.config_version === run.config_version && other.config.fingerprint !== run.config.fingerprint,
  );
  return `${prefix}${run.config_version}${ambiguous ? "*" : ""}`;
}

/** Dataset label: version plus the number of cases it held. */
export function datasetLabel(version: string, caseCount: number): string {
  return `${version} (${caseCount})`;
}

export const ACTIVE_RUN_STATUSES: readonly EvalRunStatus[] = ["queued", "running"];

export function isActiveRun(run: { status: EvalRunStatus }): boolean {
  return ACTIVE_RUN_STATUSES.includes(run.status);
}

/** True when the payload (a run, a run list, a run detail or either dashboard) holds a queued/running run. */
export function hasActiveRun(data: unknown): boolean {
  if (data == null || typeof data !== "object") return false;
  if (Array.isArray(data)) return data.some(hasActiveRun);
  const d = data as Record<string, unknown>;
  if (typeof d.status === "string" && (ACTIVE_RUN_STATUSES as readonly string[]).includes(d.status)) {
    return true;
  }
  return ["run", "latest", "runs", "recent_runs"].some((k) => hasActiveRun(d[k]));
}
