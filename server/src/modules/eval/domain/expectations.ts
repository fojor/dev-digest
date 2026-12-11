import { normalizePath, rangesOverlap } from './scoring.js';
import type { Expectation } from './types.js';

export const MAX_EXPECTATIONS = 20;

export interface Contradiction {
  mustFindIndex: number;
  mustNotFlagIndex: number;
}

/** A must_find and a must_not_flag overlapping on the same file (AC-12). */
export function findContradictions(expectations: readonly Expectation[]): Contradiction[] {
  const out: Contradiction[] = [];
  expectations.forEach((a, i) => {
    if (a.kind !== 'must_find') return;
    expectations.forEach((b, j) => {
      if (b.kind !== 'must_not_flag') return;
      if (normalizePath(a.file) === normalizePath(b.file) && rangesOverlap(a, b)) {
        out.push({ mustFindIndex: i, mustNotFlagIndex: j });
      }
    });
  });
  return out;
}

/** Indices of expectations whose file is not among the frozen diff's files (AC-11). */
export function filesMissingFromDiff(
  expectations: readonly Expectation[],
  files: readonly string[],
): number[] {
  const known = new Set(files.map(normalizePath));
  const missing: number[] = [];
  expectations.forEach((exp, i) => {
    if (!known.has(normalizePath(exp.file))) missing.push(i);
  });
  return missing;
}

export type StructuralIssue =
  | { code: 'empty' }
  | { code: 'too_many'; max: number }
  | { code: 'bad_range'; index: number };

/** Structural rules that need no diff: 1..20 entries, start <= end, lines >= 1. */
export function structuralIssues(expectations: readonly Expectation[]): StructuralIssue[] {
  const issues: StructuralIssue[] = [];
  if (expectations.length === 0) issues.push({ code: 'empty' });
  if (expectations.length > MAX_EXPECTATIONS) issues.push({ code: 'too_many', max: MAX_EXPECTATIONS });
  expectations.forEach((e, index) => {
    if (e.startLine < 1 || e.endLine < 1 || e.startLine > e.endLine) {
      issues.push({ code: 'bad_range', index });
    }
  });
  return issues;
}
