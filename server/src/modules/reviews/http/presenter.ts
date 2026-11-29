import type { SmartDiffResponse } from '@devdigest/shared';
import type { SmartDiffView } from '../domain/smart-diff/types.js';

/** Domain view → API contract (snake_case). `pseudocode_summary` is omitted (nullish). */
export function presentSmartDiff(v: SmartDiffView): SmartDiffResponse {
  return {
    groups: v.groups.map((g) => ({
      role: g.role,
      files: g.files.map((f) => ({
        path: f.path,
        additions: f.additions,
        deletions: f.deletions,
        finding_lines: f.findingLines,
      })),
    })),
    split_suggestion: {
      too_big: v.split.tooBig,
      total_lines: v.split.totalLines,
      proposed_splits: v.split.proposedSplits,
    },
  };
}
