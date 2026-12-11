import type {
  CaseStatusPair,
  MetricChange,
  Regression,
  RunRecord,
  ScoredMetric,
} from './types.js';

/** Banner threshold in percentage points (AC-60, decision D6). */
export const REGRESSION_THRESHOLD_POINTS = 2;

const METRICS: ScoredMetric[] = ['recall', 'precision', 'groundingPassRate'];

function round(n: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/**
 * Regression of `latest` against `previous` (both completed full runs of the same owner).
 * `previous` must be the previous *comparable* run; a different dataset version or a missing
 * previous run yields no banner. A `null` metric on either side never triggers (AC-62).
 * `caseStatuses` pairs `base` = previous status and `head` = latest status per case.
 */
export function detectRegression(
  latest: RunRecord,
  previous: RunRecord | null,
  caseStatuses: readonly CaseStatusPair[],
): Regression | null {
  if (!previous || !latest.metrics || !previous.metrics) return null;
  if (previous.datasetVersion !== latest.datasetVersion) return null;

  const regressed: MetricChange[] = [];
  const improved: MetricChange[] = [];
  for (const metric of METRICS) {
    const head = latest.metrics[metric];
    const base = previous.metrics[metric];
    if (head === null || base === null) continue;
    const points = round((head - base) * 100, 6);
    if (points <= -REGRESSION_THRESHOLD_POINTS) regressed.push({ metric, deltaPoints: round(points, 2) });
    else if (points >= REGRESSION_THRESHOLD_POINTS) improved.push({ metric, deltaPoints: round(points, 2) });
  }

  const newlyFailingCases = caseStatuses.filter(
    (c) => c.base === 'passed' && (c.head === 'failed' || c.head === 'errored'),
  ).length;

  if (regressed.length === 0 && newlyFailingCases === 0) return null;
  return {
    baseRunId: previous.id,
    headRunId: latest.id,
    newlyFailingCases,
    regressed,
    improved,
  };
}
