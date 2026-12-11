import type {
  CaseResultStatus,
  Expectation,
  ExpectationMatch,
  FindingClass,
  GroundedFinding,
  ScoredFinding,
} from './types.js';

/** Strip one leading `./`, `a/` or `b/`; the compare itself is exact and case-sensitive (AC-26). */
export function normalizePath(path: string): string {
  if (path.startsWith('./')) return path.slice(2);
  if (path.startsWith('a/') || path.startsWith('b/')) return path.slice(2);
  return path;
}

interface Range {
  startLine: number;
  endLine: number;
}

function bounds(r: Range): [number, number] {
  return r.startLine <= r.endLine ? [r.startLine, r.endLine] : [r.endLine, r.startLine];
}

/** Number of lines two closed ranges share (reversed ranges are normalised); 0 = disjoint. */
export function overlapLength(a: Range, b: Range): number {
  const [a1, a2] = bounds(a);
  const [b1, b2] = bounds(b);
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1) + 1);
}

export function rangesOverlap(a: Range, b: Range): boolean {
  return overlapLength(a, b) > 0;
}

function sameFile(a: string, b: string): boolean {
  return normalizePath(a) === normalizePath(b);
}

function touches(exp: Expectation, finding: GroundedFinding): boolean {
  return sameFile(exp.file, finding.file) && rangesOverlap(exp, finding);
}

/**
 * One-to-one assignment of grounded findings to `must_find` expectations (AC-27).
 * Candidate pairs are ordered by largest overlap, then smallest start-line distance, then the
 * finding's position, then the expectation's position; each side is used at most once.
 * Returns, per expectation index, the matched finding index (always null for `must_not_flag`).
 */
export function matchCase(
  expectations: readonly Expectation[],
  findings: readonly GroundedFinding[],
): (number | null)[] {
  const pairs: { e: number; f: number; overlap: number; distance: number }[] = [];
  expectations.forEach((exp, e) => {
    if (exp.kind !== 'must_find') return;
    findings.forEach((finding, f) => {
      if (!touches(exp, finding)) return;
      pairs.push({
        e,
        f,
        overlap: overlapLength(exp, finding),
        distance: Math.abs(bounds(exp)[0] - bounds(finding)[0]),
      });
    });
  });
  pairs.sort((x, y) => y.overlap - x.overlap || x.distance - y.distance || x.f - y.f || x.e - y.e);

  const result: (number | null)[] = expectations.map(() => null);
  const takenFindings = new Set<number>();
  for (const p of pairs) {
    if (result[p.e] !== null || takenFindings.has(p.f)) continue;
    result[p.e] = p.f;
    takenFindings.add(p.f);
  }
  return result;
}

/**
 * Classify every grounded finding exactly once (AC-28). Order of checks: tp, duplicate
 * (overlaps a must_find that another finding already matched), fp_must_not_flag, fp_unlabelled.
 */
export function classifyFindings(
  expectations: readonly Expectation[],
  findings: readonly GroundedFinding[],
  matches: readonly (number | null)[],
): FindingClass[] {
  const matchedFinding = new Set(matches.filter((m): m is number => m !== null));
  return findings.map((finding, f) => {
    if (matchedFinding.has(f)) return 'tp';
    const overlapsMatchedMustFind = expectations.some(
      (exp, e) => exp.kind === 'must_find' && matches[e] !== null && touches(exp, finding),
    );
    if (overlapsMatchedMustFind) return 'duplicate';
    const overlapsMustNotFlag = expectations.some(
      (exp) => exp.kind === 'must_not_flag' && touches(exp, finding),
    );
    return overlapsMustNotFlag ? 'fp_must_not_flag' : 'fp_unlabelled';
  });
}

/** passed iff not errored, every must_find matched and no fp_must_not_flag (AC-32). */
export function caseStatus(
  expectations: readonly Expectation[],
  matches: readonly (number | null)[],
  classes: readonly FindingClass[],
): Exclude<CaseResultStatus, 'pending' | 'errored'> {
  const allFound = expectations.every((exp, e) => exp.kind !== 'must_find' || matches[e] !== null);
  const noForbidden = !classes.includes('fp_must_not_flag');
  return allFound && noForbidden ? 'passed' : 'failed';
}

export interface ScoredCase {
  status: 'passed' | 'failed';
  expectations: ExpectationMatch[];
  findings: ScoredFinding[];
}

/** Pure scorer of one case: no LLM, no I/O (AC-25). */
export function scoreCase(
  expectations: readonly Expectation[],
  findings: readonly GroundedFinding[],
): ScoredCase {
  const matches = matchCase(expectations, findings);
  const classes = classifyFindings(expectations, findings, matches);
  return {
    status: caseStatus(expectations, matches, classes),
    expectations: expectations.map((exp, e) => ({ ...exp, matchedFindingIndex: matches[e] ?? null })),
    findings: findings.map((finding, f) => ({ ...finding, classification: classes[f]! })),
  };
}
