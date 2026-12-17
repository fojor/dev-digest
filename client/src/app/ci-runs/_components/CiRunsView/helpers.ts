import type { CiRunView, CiRunsPage } from "@devdigest/shared";
import { formatCost } from "@/lib/format-cost";

export const EM_DASH = "—";

export type VerdictKey = "approve" | "requestChanges" | "comment";

const VERDICT_KEYS: Record<NonNullable<CiRunView["verdict"]>, VerdictKey> = {
  APPROVE: "approve",
  REQUEST_CHANGES: "requestChanges",
  COMMENT: "comment",
};

export const verdictKey = (v: CiRunView["verdict"]): VerdictKey | null => (v ? VERDICT_KEYS[v] : null);

/** i18n key suffix of `runs.runStatus.*` (same as the status value). */
export const statusKey = (s: CiRunView["status"]): CiRunView["status"] => s;

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return EM_DASH;
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const total = Math.round(sec);
  return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, "0")}s`;
}

/** "2026-12-15 10:00" (UTC); the raw string when it does not parse. */
export function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 16).replace("T", " ");
}

export interface RowCells {
  verdict: VerdictKey | null;
  findings: string;
  cost: string;
  duration: string;
}

/** Cells of a run row: failed / cancelled runs have no result, so verdict, findings and cost are "—" (AC39). */
export function rowCells(run: CiRunView): RowCells {
  const hasResult = run.status === "completed";
  return {
    verdict: hasResult ? verdictKey(run.verdict) : null,
    findings: hasResult && run.findings ? String(run.findings.total) : EM_DASH,
    cost: hasResult ? formatCost(run.cost_usd) : EM_DASH,
    duration: formatDuration(run.duration_ms),
  };
}

export interface SyncNotice {
  /** Key under `runs.syncFailed.*`. */
  reasonKey: NonNullable<CiRunsPage["sync"]["failure"]>;
  /** `runs.syncUpTo` with the last good sync time, or `runs.syncNever`. */
  key: "runs.syncUpTo" | "runs.syncNever";
  time: string | null;
}

/** NFR12: the notice names WHY the sync failed (a 403 is not "could not reach GitHub"). */
export function syncNotice(sync: CiRunsPage["sync"]): SyncNotice {
  return {
    reasonKey: sync.failure ?? "unreachable",
    key: sync.up_to ? "runs.syncUpTo" : "runs.syncNever",
    time: sync.up_to ? formatTime(sync.up_to) : null,
  };
}
