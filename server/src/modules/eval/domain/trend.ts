import type { RunRecord, ScoredMetric, TrendPoint } from './types.js';

export const SPARKLINE_MAX_RUNS = 10;

function completedFull(runs: readonly RunRecord[]): RunRecord[] {
  return runs
    .filter((r) => r.scope === 'full' && r.status === 'completed')
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime() || (a.id < b.id ? -1 : 1));
}

/** The newest completed full run, or null (single-case and unfinished runs are excluded, AC-52). */
export function latestCompletedFull(runs: readonly RunRecord[]): RunRecord | null {
  const sorted = completedFull(runs);
  return sorted[sorted.length - 1] ?? null;
}

/** One point per completed full run in the window, oldest first (AC-63, AC-65). */
export function trendPoints(runs: readonly RunRecord[], windowStart: Date): TrendPoint[] {
  const inWindow = completedFull(runs).filter((r) => r.startedAt.getTime() >= windowStart.getTime());
  return inWindow.map((r, i) => ({
    runId: r.id,
    startedAt: r.startedAt,
    recall: r.metrics?.recall ?? null,
    precision: r.metrics?.precision ?? null,
    groundingPassRate: r.metrics?.groundingPassRate ?? null,
    model: r.model,
    configVersion: r.configVersion,
    fingerprint: r.fingerprint,
    datasetVersion: r.datasetVersion,
    caseCount: r.caseCount,
    costUsd: r.costUsd,
    costPartial: r.costPartial,
    trials: r.trials,
    datasetChangedFromPrevious: i > 0 && inWindow[i - 1]!.datasetVersion !== r.datasetVersion,
  }));
}

/**
 * Splits one metric series into drawable segments of point indexes: a `null` value is a gap
 * (never zero, AC-66) and a dataset change breaks the line (AC-65).
 */
export function segmentSeries(points: readonly TrendPoint[], metric: ScoredMetric): number[][] {
  const segments: number[][] = [];
  let current: number[] = [];
  points.forEach((p, i) => {
    if (p[metric] === null) {
      if (current.length) segments.push(current);
      current = [];
      return;
    }
    if (p.datasetChangedFromPrevious && current.length) {
      segments.push(current);
      current = [];
    }
    current.push(i);
  });
  if (current.length) segments.push(current);
  return segments;
}

/**
 * Latest <= 10 completed full runs sharing the latest full run's dataset version,
 * oldest first (AC-68).
 */
export function sparklineRuns(runs: readonly RunRecord[]): RunRecord[] {
  const sorted = completedFull(runs);
  const latest = sorted[sorted.length - 1];
  if (!latest) return [];
  return sorted.filter((r) => r.datasetVersion === latest.datasetVersion).slice(-SPARKLINE_MAX_RUNS);
}

/** The newest completed full run before `latest` with the same dataset version (AC-36, AC-60). */
export function previousComparable(runs: readonly RunRecord[], latest: RunRecord): RunRecord | null {
  const earlier = completedFull(runs).filter(
    (r) =>
      r.id !== latest.id &&
      r.datasetVersion === latest.datasetVersion &&
      r.startedAt.getTime() <= latest.startedAt.getTime(),
  );
  return earlier[earlier.length - 1] ?? null;
}
