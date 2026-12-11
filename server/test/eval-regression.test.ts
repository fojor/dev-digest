import { describe, it, expect } from 'vitest';
import { detectRegression } from '../src/modules/eval/domain/regression.js';
import type { RunMetrics, RunRecord } from '../src/modules/eval/domain/types.js';

const metrics = (over: Partial<RunMetrics> = {}): RunMetrics => ({
  recall: 0.8,
  precision: 0.8,
  groundingPassRate: 0.9,
  invalidCitations: 0,
  casesPassed: 4,
  casesTotal: 5,
  casesErrored: 0,
  tp: 4,
  fpMustNotFlag: 0,
  fpUnlabelled: 1,
  duplicates: 0,
  ...over,
});

const run = (id: string, m: RunMetrics | null, dataset = 'ds-aaaaaa'): RunRecord => ({
  id,
  scope: 'full',
  status: 'completed',
  startedAt: new Date('2026-12-01T00:00:00Z'),
  datasetVersion: dataset,
  caseCount: 5,
  model: 'm',
  configVersion: 1,
  fingerprint: 'f',
  costUsd: null,
  costPartial: false,
  trials: 1,
  metrics: m,
});

describe('detectRegression (AC-60..AC-62)', () => {
  it('flags a drop of >= 2 points and reports improvements >= 2 points', () => {
    const prev = run('p', metrics());
    const head = run('h', metrics({ recall: 0.7, precision: 0.85 }));
    const r = detectRegression(head, prev, []);
    expect(r).toMatchObject({ baseRunId: 'p', headRunId: 'h', newlyFailingCases: 0 });
    expect(r!.regressed).toEqual([{ metric: 'recall', deltaPoints: -10 }]);
    expect(r!.improved).toEqual([{ metric: 'precision', deltaPoints: 5 }]);
  });

  it('a drop of exactly 2 points triggers; 1.9 does not', () => {
    const prev = run('p', metrics({ recall: 0.8 }));
    expect(detectRegression(run('h', metrics({ recall: 0.78 })), prev, [])).not.toBeNull();
    expect(detectRegression(run('h', metrics({ recall: 0.781 })), prev, [])).toBeNull();
  });

  it('a passed -> failed/errored case triggers even with flat metrics', () => {
    const r = detectRegression(run('h', metrics()), run('p', metrics()), [
      { caseId: '1', caseName: 'a', base: 'passed', head: 'failed' },
      { caseId: '2', caseName: 'b', base: 'passed', head: 'errored' },
      { caseId: '3', caseName: 'c', base: 'failed', head: 'passed' },
    ]);
    expect(r!.newlyFailingCases).toBe(2);
    expect(r!.regressed).toEqual([]);
  });

  it('no banner without a previous comparable run or across a dataset change', () => {
    expect(detectRegression(run('h', metrics({ recall: 0 })), null, [])).toBeNull();
    expect(detectRegression(run('h', metrics({ recall: 0 })), run('p', metrics(), 'ds-bbbbbb'), [])).toBeNull();
  });

  it('a null metric on either side never triggers', () => {
    expect(detectRegression(run('h', metrics({ recall: null })), run('p', metrics()), [])).toBeNull();
    expect(detectRegression(run('h', metrics()), run('p', metrics({ recall: null })), [])).toBeNull();
  });

  it('returns null when nothing triggers and when metrics are missing', () => {
    expect(detectRegression(run('h', metrics()), run('p', metrics()), [])).toBeNull();
    expect(detectRegression(run('h', null), run('p', metrics()), [])).toBeNull();
  });
});
