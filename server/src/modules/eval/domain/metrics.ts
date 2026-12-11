import type { CaseResult, RunCost, RunMetrics } from './types.js';

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}

/**
 * Run-level metrics from per-case results (AC-29..AC-32). A denominator of 0 gives `null`.
 * An errored case adds its must_find expectations to the recall denominator only (AC-22).
 * `pending` results (never reached) count toward `casesTotal` and nothing else.
 */
export function aggregateRun(results: readonly CaseResult[]): RunMetrics {
  let mustFind = 0;
  let matched = 0;
  let tp = 0;
  let fpMustNotFlag = 0;
  let fpUnlabelled = 0;
  let duplicates = 0;
  let grounded = 0;
  let dropped = 0;
  let casesPassed = 0;
  let casesErrored = 0;

  for (const r of results) {
    if (r.status === 'pending') continue;
    mustFind += r.expectations.filter((e) => e.kind === 'must_find').length;
    if (r.status === 'errored') {
      casesErrored++;
      continue;
    }
    if (r.status === 'passed') casesPassed++;
    matched += r.expectations.filter(
      (e) => e.kind === 'must_find' && e.matchedFindingIndex !== null,
    ).length;
    grounded += r.findings.length;
    dropped += r.dropped.length;
    for (const f of r.findings) {
      if (f.classification === 'tp') tp++;
      else if (f.classification === 'fp_must_not_flag') fpMustNotFlag++;
      else if (f.classification === 'fp_unlabelled') fpUnlabelled++;
      else duplicates++;
    }
  }

  return {
    recall: ratio(matched, mustFind),
    precision: ratio(tp, tp + fpMustNotFlag + fpUnlabelled),
    groundingPassRate: ratio(grounded, grounded + dropped),
    invalidCitations: dropped,
    casesPassed,
    casesTotal: results.length,
    casesErrored,
    tp,
    fpMustNotFlag,
    fpUnlabelled,
    duplicates,
  };
}

/** Sum of known per-case costs; any unknown cost makes the sum a lower bound (AC-35). */
export function sumCost(results: readonly Pick<CaseResult, 'status' | 'costUsd'>[]): RunCost {
  let total = 0;
  let known = 0;
  let partial = false;
  for (const r of results) {
    if (r.status === 'pending') continue;
    if (r.costUsd === null) partial = true;
    else {
      total += r.costUsd;
      known++;
    }
  }
  return { costUsd: known === 0 ? null : total, partial };
}
