import type { ConventionList } from '@devdigest/shared';

export interface ConventionRow {
  rule: string;
  category: string;
  evidence: string;
}

export interface ConventionsResult {
  scan: { scanned_at: string; sample_count: number } | null;
  scanning: boolean;
  total: number;
  pending: number;
  conventions: ConventionRow[];
  next_offset: number | null;
  hint?: string;
}

export const HINT_NEVER_SCANNED =
  'Never scanned. Next: run Extract on the DevDigest Conventions page (this server cannot start a scan), then call get_conventions again.';
export const HINT_SCANNING = 'A conventions scan is running. Next: call get_conventions again in about 1 min.';

/** Accepted candidates only, API order kept; the scan state drives the hint. */
export function toConventionsResult(
  list: ConventionList,
  opts: { limit: number; offset: number },
): ConventionsResult {
  const accepted = list.candidates.filter((c) => c.status === 'accepted');
  const pending = list.candidates.filter((c) => c.status === 'pending').length;
  const page = accepted.slice(opts.offset, opts.offset + opts.limit);
  const end = opts.offset + page.length;
  const result: ConventionsResult = {
    scan: list.scan ? { scanned_at: list.scan.scanned_at, sample_count: list.scan.sample_count } : null,
    scanning: list.scanning,
    total: accepted.length,
    pending,
    conventions: page.map((c) => ({
      rule: c.rule,
      category: c.category,
      evidence: `${c.evidence_path}:${c.evidence_start_line}-${c.evidence_end_line}`,
    })),
    next_offset: end < accepted.length ? end : null,
  };
  if (list.scanning) result.hint = HINT_SCANNING;
  else if (!list.scan) result.hint = HINT_NEVER_SCANNED;
  else if (accepted.length === 0) {
    result.hint = `Scanned, but no accepted conventions yet (${pending} pending). Next: accept candidates on the DevDigest Conventions page, then call get_conventions again.`;
  }
  return result;
}
