import { describe, it, expect } from 'vitest';
import {
  caseStatus,
  classifyFindings,
  matchCase,
  normalizePath,
  overlapLength,
  rangesOverlap,
  scoreCase,
} from '../src/modules/eval/domain/scoring.js';
import { aggregateRun } from '../src/modules/eval/domain/metrics.js';
import type {
  CaseResult,
  Expectation,
  GroundedFinding,
} from '../src/modules/eval/domain/types.js';

const exp = (
  kind: Expectation['kind'],
  startLine: number,
  endLine: number,
  file = 'src/a.ts',
): Expectation => ({ kind, file, startLine, endLine });

const fnd = (startLine: number, endLine: number, file = 'src/a.ts'): GroundedFinding => ({
  file,
  startLine,
  endLine,
  title: 't',
  severity: 'major',
  category: 'bug',
  rationale: 'r',
});

describe('path and range helpers (AC-26)', () => {
  it('strips one leading ./, a/ or b/', () => {
    expect(normalizePath('./src/a.ts')).toBe('src/a.ts');
    expect(normalizePath('a/src/a.ts')).toBe('src/a.ts');
    expect(normalizePath('b/src/a.ts')).toBe('src/a.ts');
    expect(normalizePath('src/a.ts')).toBe('src/a.ts');
  });

  it('closed ranges: overlap by one line matches, adjacent does not, reversed is normalised', () => {
    expect(rangesOverlap({ startLine: 1, endLine: 5 }, { startLine: 5, endLine: 9 })).toBe(true);
    expect(rangesOverlap({ startLine: 1, endLine: 5 }, { startLine: 6, endLine: 9 })).toBe(false);
    expect(overlapLength({ startLine: 9, endLine: 5 }, { startLine: 1, endLine: 6 })).toBe(2);
  });
});

describe('matching (AC-26, AC-27)', () => {
  it('same file + overlap matches; other file and adjacent do not; prefixes are ignored', () => {
    expect(matchCase([exp('must_find', 10, 12)], [fnd(12, 14)])).toEqual([0]);
    expect(matchCase([exp('must_find', 10, 12)], [fnd(13, 14)])).toEqual([null]);
    expect(matchCase([exp('must_find', 10, 12)], [fnd(10, 12, 'src/b.ts')])).toEqual([null]);
    expect(matchCase([exp('must_find', 10, 12)], [fnd(10, 12, 'b/src/a.ts')])).toEqual([0]);
    // exact, case-sensitive
    expect(matchCase([exp('must_find', 10, 12)], [fnd(10, 12, 'src/A.ts')])).toEqual([null]);
  });

  it('is case-insensitive to labels: only file and lines matter', () => {
    const e = { ...exp('must_find', 1, 3), severity: 'critical', title: 'x' };
    const f = { ...fnd(2, 2), severity: 'nit', title: 'y' };
    expect(matchCase([e], [f])).toEqual([0]);
  });

  it('two findings on one expectation: the larger overlap wins, the other is a duplicate', () => {
    const e = [exp('must_find', 10, 20)];
    const f = [fnd(10, 11), fnd(10, 20)];
    const m = matchCase(e, f);
    expect(m).toEqual([1]);
    expect(classifyFindings(e, f, m)).toEqual(['duplicate', 'tp']);
  });

  it('ties on overlap and distance go to the earlier finding', () => {
    const m = matchCase([exp('must_find', 10, 12)], [fnd(10, 12), fnd(10, 12)]);
    expect(m).toEqual([0]);
  });

  it('one finding spanning two expectations satisfies only one of them', () => {
    const e = [exp('must_find', 10, 11), exp('must_find', 12, 20)];
    const f = [fnd(10, 20)];
    const m = matchCase(e, f);
    // overlap 9 with the second beats overlap 2 with the first
    expect(m).toEqual([null, 0]);
    expect(caseStatus(e, m, classifyFindings(e, f, m))).toBe('failed');
  });

  it('never matches must_not_flag expectations', () => {
    expect(matchCase([exp('must_not_flag', 1, 5)], [fnd(1, 5)])).toEqual([null]);
  });
});

describe('classification (AC-28)', () => {
  it('assigns each of the four classes', () => {
    const e = [exp('must_find', 1, 5), exp('must_not_flag', 20, 25)];
    const f = [fnd(1, 5), fnd(3, 4), fnd(22, 22), fnd(40, 41)];
    const m = matchCase(e, f);
    expect(classifyFindings(e, f, m)).toEqual(['tp', 'duplicate', 'fp_must_not_flag', 'fp_unlabelled']);
  });
});

describe('case status (AC-32)', () => {
  it('duplicate and unlabelled findings do not fail a case', () => {
    const r = scoreCase([exp('must_find', 1, 5)], [fnd(1, 5), fnd(2, 3), fnd(90, 91)]);
    expect(r.status).toBe('passed');
  });

  it('fp_must_not_flag fails a case even when every must_find matched', () => {
    const r = scoreCase(
      [exp('must_find', 1, 5), exp('must_not_flag', 20, 25)],
      [fnd(1, 5), fnd(21, 21)],
    );
    expect(r.status).toBe('failed');
  });

  it('a missed must_find fails the case; a must_not_flag only case with no findings passes', () => {
    expect(scoreCase([exp('must_find', 1, 5)], []).status).toBe('failed');
    expect(scoreCase([exp('must_not_flag', 1, 5)], []).status).toBe('passed');
  });

  it('records matched index per expectation', () => {
    const r = scoreCase([exp('must_find', 1, 5)], [fnd(90, 91), fnd(2, 2)]);
    expect(r.expectations[0]!.matchedFindingIndex).toBe(1);
    expect(r.findings.map((x) => x.classification)).toEqual(['fp_unlabelled', 'tp']);
  });
});

describe('purity and performance (AC-25, NFR)', () => {
  it('scores 100 cases x 50 findings quickly', () => {
    const expectations = Array.from({ length: 5 }, (_, i) => exp('must_find', i * 10 + 1, i * 10 + 5));
    const findings = Array.from({ length: 50 }, (_, i) => fnd(i * 3 + 1, i * 3 + 2));
    const start = performance.now();
    const results: CaseResult[] = [];
    for (let c = 0; c < 100; c++) {
      const s = scoreCase(expectations, findings);
      results.push({
        caseId: String(c),
        caseName: `c${c}`,
        position: c,
        status: s.status,
        expectations: s.expectations,
        findings: s.findings,
        dropped: [],
        durationMs: 1,
        tokensIn: 1,
        tokensOut: 1,
        costUsd: 0,
      });
    }
    aggregateRun(results);
    const ms = performance.now() - start;
    console.log(`eval scoring 100x50: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(1000);
  });
});
