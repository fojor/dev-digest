import type { SmartDiffRole } from '@devdigest/shared';
import type { Review, ReviewFinding } from '../types.js';
import { classifyFile } from './classify.js';
import { GROUP_ORDER } from './constants.js';
import type { SmartDiffFileView, SmartDiffInputFile, SmartDiffView } from './types.js';

/**
 * Findings of the newest review per agent. `rows` are newest-first; the first
 * row per `agentId ?? '∅'` wins. The client mirrors this rule in
 * `selectDiffFindings` (DiffTab/helpers.ts) — keep both in sync.
 */
export function latestFindingsPerAgent(
  rows: { review: Review; findings: ReviewFinding[] }[],
): ReviewFinding[] {
  const seen = new Set<string>();
  const out: ReviewFinding[] = [];
  for (const { review, findings } of rows) {
    const key = review.agentId ?? '∅';
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(...findings);
  }
  return out;
}

/** Group files by role (non-empty roles only, in display order) with active finding lines. */
export function buildSmartDiff(files: SmartDiffInputFile[], findings: ReviewFinding[]): SmartDiffView {
  const buckets = new Map<SmartDiffRole, SmartDiffFileView[]>();
  let totalLines = 0;
  for (const f of files) {
    totalLines += f.additions + f.deletions;
    const lines = [
      ...new Set(
        findings.filter((x) => x.file === f.path && x.dismissedAt === null).map((x) => x.startLine),
      ),
    ].sort((a, b) => a - b);
    const role = classifyFile(f.path);
    const list = buckets.get(role) ?? [];
    list.push({ path: f.path, additions: f.additions, deletions: f.deletions, findingLines: lines });
    buckets.set(role, list);
  }
  const groups = GROUP_ORDER.flatMap((role) => {
    const list = buckets.get(role);
    return list ? [{ role, files: list }] : [];
  });
  return { groups, split: { tooBig: false, totalLines, proposedSplits: [] } };
}
