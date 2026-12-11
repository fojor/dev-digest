import { describe, it, expect } from 'vitest';
import { assertComparable, compareRuns } from '../src/modules/eval/domain/comparison.js';
import type {
  AgentRunConfig,
  ComparableRun,
  RunMetrics,
} from '../src/modules/eval/domain/types.js';

const metrics = (over: Partial<RunMetrics> = {}): RunMetrics => ({
  recall: 0.5,
  precision: 0.5,
  groundingPassRate: 1,
  invalidCitations: 1,
  casesPassed: 2,
  casesTotal: 4,
  casesErrored: 0,
  tp: 2,
  fpMustNotFlag: 0,
  fpUnlabelled: 2,
  duplicates: 0,
  ...over,
});

const config = (over: Partial<AgentRunConfig> = {}): AgentRunConfig => ({
  kind: 'agent',
  agentVersion: 1,
  fingerprint: 'f',
  provider: 'openai',
  model: 'm',
  strategy: 'single-pass',
  systemPrompt: 'p',
  skills: [{ id: 's1', name: 'S1', version: 1 }],
  ...over,
});

let n = 0;
function run(over: Partial<ComparableRun> & { day: number }): ComparableRun {
  const { day, ...rest } = over;
  n++;
  return {
    id: `r${n}`,
    owner: { kind: 'agent', id: 'a1' },
    scope: 'full',
    status: 'completed',
    startedAt: new Date(Date.UTC(2026, 11, day)),
    datasetVersion: 'ds-aaaaaa',
    metrics: metrics(),
    costUsd: 1,
    config: config(),
    ...rest,
  };
}

describe('assertComparable (AC-39)', () => {
  it('rejects different owners, single-case and unfinished runs', () => {
    const a = run({ day: 1 });
    expect(() => assertComparable(a, run({ day: 2, owner: { kind: 'agent', id: 'a2' } }))).toThrowError(
      expect.objectContaining({ code: 'eval_runs_not_comparable' }),
    );
    expect(() => assertComparable(a, run({ day: 2, scope: 'single_case' }))).toThrow();
    expect(() => assertComparable(a, run({ day: 2, status: 'running' }))).toThrow();
    expect(() => assertComparable(a, run({ day: 2 }))).not.toThrow();
  });
});

describe('compareRuns (AC-37, AC-38, AC-40)', () => {
  it('orders older -> newer and computes null-safe deltas', () => {
    const older = run({ day: 1, metrics: metrics({ recall: 0.5 }), costUsd: 1 });
    const newer = run({ day: 2, metrics: metrics({ recall: 0.75, precision: null }), costUsd: 1.5 });
    const c = compareRuns(newer, older, new Map(), new Map(), []);
    expect(c.baseRunId).toBe(older.id);
    expect(c.headRunId).toBe(newer.id);
    expect(c.metricDeltas.recall).toBeCloseTo(0.25);
    expect(c.metricDeltas.precision).toBeNull();
    expect(c.metricDeltas.costUsd).toBeCloseTo(0.5);
  });

  it('diffs the config: prompt, model, skills added / removed / version-changed', () => {
    const base = run({ day: 1 });
    const head = run({
      day: 2,
      config: config({
        systemPrompt: 'q',
        model: 'm2',
        skills: [{ id: 's1', name: 'S1', version: 3 }, { id: 's2', name: 'S2', version: 1 }],
      }),
    });
    const d = compareRuns(base, head, new Map(), new Map(), []).configDiff;
    expect(d.systemPromptChanged).toBe(true);
    expect(d.modelChanged).toBe(true);
    expect(d.providerChanged).toBe(false);
    expect(d.skillsAdded).toEqual([{ id: 's2', name: 'S2' }]);
    expect(d.skillsRemoved).toEqual([]);
    expect(d.skillsVersionChanged).toEqual([{ id: 's1', name: 'S1', from: 1, to: 3 }]);
  });

  it('reports added / removed / changed cases when dataset versions differ and no case changes', () => {
    const base = run({ day: 1 });
    const head = run({ day: 2, datasetVersion: 'ds-bbbbbb' });
    const c = compareRuns(
      base,
      head,
      new Map([['1', 'x'], ['2', 'y'], ['3', 'z']]),
      new Map([['1', 'x'], ['2', 'CHANGED'], ['4', 'w']]),
      [{ caseId: '1', caseName: 'one', base: 'passed', head: 'failed' }],
    );
    expect(c.sameDataset).toBe(false);
    expect(c.datasetDiff).toEqual({ added: 1, removed: 1, changed: 1 });
    expect(c.caseChanges).toEqual([]);
  });

  it('lists status changes only when datasets are equal', () => {
    const base = run({ day: 1 });
    const head = run({ day: 2 });
    const c = compareRuns(base, head, new Map(), new Map(), [
      { caseId: '1', caseName: 'one', base: 'passed', head: 'failed' },
      { caseId: '2', caseName: 'two', base: 'passed', head: 'passed' },
    ]);
    expect(c.sameDataset).toBe(true);
    expect(c.caseChanges).toEqual([{ caseId: '1', caseName: 'one', base: 'passed', head: 'failed' }]);
  });

  it('keeps case status direction when the arguments arrive newer-first', () => {
    const older = run({ day: 1 });
    const newer = run({ day: 2 });
    const c = compareRuns(newer, older, new Map(), new Map(), [
      // caller passes statuses as (first arg = newer) -> base column = newer's status
      { caseId: '1', caseName: 'one', base: 'failed', head: 'passed' },
    ]);
    expect(c.caseChanges).toEqual([{ caseId: '1', caseName: 'one', base: 'passed', head: 'failed' }]);
  });
});
