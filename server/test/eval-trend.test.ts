import { describe, it, expect } from 'vitest';
import {
  latestCompletedFull,
  previousComparable,
  segmentSeries,
  sparklineRuns,
  trendPoints,
} from '../src/modules/eval/domain/trend.js';
import type { RunMetrics, RunRecord } from '../src/modules/eval/domain/types.js';

const metrics = (recall: number | null): RunMetrics => ({
  recall,
  precision: 0.5,
  groundingPassRate: 1,
  invalidCitations: 0,
  casesPassed: 1,
  casesTotal: 1,
  casesErrored: 0,
  tp: 1,
  fpMustNotFlag: 0,
  fpUnlabelled: 0,
  duplicates: 0,
});

let n = 0;
function run(over: Partial<RunRecord> & { day: number }): RunRecord {
  const { day, ...rest } = over;
  n++;
  return {
    id: `r${n}`,
    scope: 'full',
    status: 'completed',
    startedAt: new Date(Date.UTC(2026, 11, day)),
    datasetVersion: 'ds-aaaaaa',
    caseCount: 3,
    model: 'm',
    configVersion: 1,
    fingerprint: 'f',
    costUsd: 0.1,
    costPartial: false,
    trials: 1,
    metrics: metrics(0.5),
    ...rest,
  };
}

describe('trendPoints (AC-63, AC-65, AC-52)', () => {
  it('keeps completed full runs inside the window, oldest first, excluding single-case runs', () => {
    const a = run({ day: 3 });
    const b = run({ day: 1 });
    const old = run({ day: 1 });
    const single = run({ day: 2, scope: 'single_case' });
    const failed = run({ day: 2, status: 'failed' });
    const pts = trendPoints([a, b, old, single, failed], new Date(Date.UTC(2026, 11, 1, 12)));
    expect(pts.map((p) => p.runId)).toEqual([a.id]);
    const all = trendPoints([a, b, single, failed], new Date(Date.UTC(2026, 11, 1)));
    expect(all.map((p) => p.runId)).toEqual([b.id, a.id]);
  });

  it('marks a dataset change from the previous point', () => {
    const pts = trendPoints(
      [run({ day: 1 }), run({ day: 2 }), run({ day: 3, datasetVersion: 'ds-bbbbbb' })],
      new Date(0),
    );
    expect(pts.map((p) => p.datasetChangedFromPrevious)).toEqual([false, false, true]);
  });
});

describe('segmentSeries (AC-65, AC-66)', () => {
  it('breaks at a dataset change and at null values, never plotting a zero', () => {
    const pts = trendPoints(
      [
        run({ day: 1 }),
        run({ day: 2 }),
        run({ day: 3, datasetVersion: 'ds-bbbbbb' }),
        run({ day: 4, datasetVersion: 'ds-bbbbbb', metrics: metrics(null) }),
        run({ day: 5, datasetVersion: 'ds-bbbbbb' }),
      ],
      new Date(0),
    );
    expect(segmentSeries(pts, 'recall')).toEqual([[0, 1], [2], [4]]);
    expect(segmentSeries(pts, 'precision')).toEqual([[0, 1], [2, 3, 4]]);
  });

  it('is empty when every value is null', () => {
    const pts = trendPoints([run({ day: 1, metrics: metrics(null) })], new Date(0));
    expect(segmentSeries(pts, 'recall')).toEqual([]);
  });
});

describe('sparklineRuns (AC-68)', () => {
  it('caps at 10 and keeps only the latest dataset version', () => {
    const runs = [run({ day: 1, datasetVersion: 'ds-old000' })];
    for (let d = 2; d <= 14; d++) runs.push(run({ day: d }));
    runs.push(run({ day: 15, scope: 'single_case' }));
    const spark = sparklineRuns(runs);
    expect(spark).toHaveLength(10);
    expect(spark.every((r) => r.datasetVersion === 'ds-aaaaaa' && r.scope === 'full')).toBe(true);
    expect(spark[9]!.startedAt.getUTCDate()).toBe(14);
  });

  it('is empty without completed full runs', () => {
    expect(sparklineRuns([run({ day: 1, status: 'running' })])).toEqual([]);
  });
});

describe('previousComparable / latestCompletedFull (AC-36)', () => {
  it('finds the newest earlier run with the same dataset version', () => {
    const a = run({ day: 1 });
    const other = run({ day: 2, datasetVersion: 'ds-bbbbbb' });
    const failed = run({ day: 3, status: 'failed' });
    const latest = run({ day: 4 });
    const runs = [latest, failed, other, a];
    expect(latestCompletedFull(runs)).toBe(latest);
    expect(previousComparable(runs, latest)).toBe(a);
  });

  it('is null when there is no comparable earlier run', () => {
    const latest = run({ day: 4 });
    expect(previousComparable([latest, run({ day: 1, datasetVersion: 'ds-x' })], latest)).toBeNull();
    expect(latestCompletedFull([])).toBeNull();
  });
});
