import { describe, it, expect } from 'vitest';
import { aggregateRun, sumCost } from '../src/modules/eval/domain/metrics.js';
import { scoreCase } from '../src/modules/eval/domain/scoring.js';
import type {
  CaseResult,
  DroppedFinding,
  Expectation,
  GroundedFinding,
} from '../src/modules/eval/domain/types.js';

const exp = (kind: Expectation['kind'], s: number, e: number): Expectation => ({
  kind,
  file: 'f.ts',
  startLine: s,
  endLine: e,
});
const fnd = (s: number, e: number): GroundedFinding => ({
  file: 'f.ts',
  startLine: s,
  endLine: e,
  title: 't',
  severity: 'major',
  category: 'bug',
  rationale: 'r',
});
const drop: DroppedFinding = {
  finding: { file: 'f.ts', startLine: 900, endLine: 901, title: 'x' },
  reason: 'line_not_in_diff',
};

function result(
  expectations: Expectation[],
  findings: GroundedFinding[],
  dropped: DroppedFinding[] = [],
  costUsd: number | null = 0.01,
): CaseResult {
  const s = scoreCase(expectations, findings);
  return {
    caseId: 'c',
    caseName: 'c',
    position: 0,
    status: s.status,
    expectations: s.expectations,
    findings: s.findings,
    dropped,
    durationMs: 10,
    tokensIn: 1,
    tokensOut: 1,
    costUsd,
  };
}

function errored(expectations: Expectation[]): CaseResult {
  return {
    caseId: 'e',
    caseName: 'e',
    position: 1,
    status: 'errored',
    error: 'timeout',
    expectations: expectations.map((e) => ({ ...e, matchedFindingIndex: null })),
    findings: [],
    dropped: [],
    durationMs: null,
    tokensIn: null,
    tokensOut: null,
    costUsd: null,
  };
}

describe('aggregateRun (AC-29..AC-32)', () => {
  it('computes recall, precision, grounding and counts', () => {
    const m = aggregateRun([
      result([exp('must_find', 1, 5), exp('must_find', 10, 12)], [fnd(1, 5), fnd(50, 51)], [drop]),
    ]);
    expect(m.recall).toBe(0.5);
    expect(m.precision).toBe(0.5);
    expect(m.groundingPassRate).toBeCloseTo(2 / 3);
    expect(m.invalidCitations).toBe(1);
    expect(m.tp).toBe(1);
    expect(m.fpUnlabelled).toBe(1);
    expect(m.casesPassed).toBe(0);
    expect(m.casesTotal).toBe(1);
  });

  it('returns null where the denominator is 0', () => {
    const m = aggregateRun([result([exp('must_not_flag', 1, 5)], [])]);
    expect(m.recall).toBeNull();
    expect(m.precision).toBeNull();
    expect(m.groundingPassRate).toBeNull();
    expect(m.casesPassed).toBe(1);
  });

  it('a finding on a must_not_flag anchor lowers precision', () => {
    const clean = aggregateRun([result([exp('must_find', 1, 5), exp('must_not_flag', 20, 25)], [fnd(1, 5)])]);
    const dirty = aggregateRun([
      result([exp('must_find', 1, 5), exp('must_not_flag', 20, 25)], [fnd(1, 5), fnd(22, 22)]),
    ]);
    expect(clean.precision).toBe(1);
    expect(dirty.precision).toBe(0.5);
    expect(dirty.fpMustNotFlag).toBe(1);
  });

  it('dropped findings never affect recall or precision', () => {
    const m = aggregateRun([result([exp('must_find', 1, 5)], [fnd(1, 5)], [drop, drop])]);
    expect(m.recall).toBe(1);
    expect(m.precision).toBe(1);
    expect(m.invalidCitations).toBe(2);
  });

  it('errored cases add must_find to the recall denominator only (AC-22)', () => {
    const m = aggregateRun([
      result([exp('must_find', 1, 5)], [fnd(1, 5)]),
      errored([exp('must_find', 1, 5), exp('must_find', 8, 9)]),
    ]);
    expect(m.recall).toBeCloseTo(1 / 3);
    expect(m.precision).toBe(1);
    expect(m.casesErrored).toBe(1);
    expect(m.casesTotal).toBe(2);
  });

  it('counts duplicates separately', () => {
    const m = aggregateRun([result([exp('must_find', 1, 5)], [fnd(1, 5), fnd(2, 3)])]);
    expect(m.duplicates).toBe(1);
    expect(m.precision).toBe(1);
  });
});

describe('sumCost (AC-35)', () => {
  it('sums known costs precisely', () => {
    expect(sumCost([result([], [], [], 0.25), result([], [], [], 0.5)])).toEqual({
      costUsd: 0.75,
      partial: false,
    });
  });

  it('is a lower bound when any cost is unknown', () => {
    expect(sumCost([result([], [], [], 0.25), errored([])])).toEqual({ costUsd: 0.25, partial: true });
  });

  it('is null and partial when nothing is known', () => {
    expect(sumCost([errored([])])).toEqual({ costUsd: null, partial: true });
  });
});
