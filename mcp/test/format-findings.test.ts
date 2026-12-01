import { ReviewRecord, RunSummary } from '@devdigest/shared';
import { describe, expect, it } from 'vitest';
import { drillDownHint, selectLatestPerAgent, toRunResult } from '../src/format/findings.js';
import { finding, review, run, UUID_A, UUID_B } from './helpers/fixtures.js';

const R = (over = {}): RunSummary => RunSummary.parse(run(over));
const REV = (over = {}): ReviewRecord => ReviewRecord.parse(review(over));
const opts = { limit: 20, offset: 0, detail: false };

describe('toRunResult', () => {
  it('formats a done run with only the default fields', () => {
    const res = toRunResult(R(), REV(), opts);
    expect(Object.keys(res)).toEqual([
      'run_id', 'agent_id', 'agent', 'status', 'ran_at', 'verdict', 'score', 'summary', 'counts', 'total', 'findings', 'next_offset',
    ]);
    expect(res.findings?.[0]).toEqual({
      id: 'f-1', severity: 'CRITICAL', category: 'security', file: 'src/db.ts', lines: '10-14', title: 'SQL injection in query builder',
    });
    expect(res.counts).toEqual({ CRITICAL: 1, WARNING: 0, SUGGESTION: 0 });
    expect(res.next_offset).toBeNull();
  });

  it('prints a single line as "10"', () => {
    const res = toRunResult(R(), REV({ findings: [finding({ start_line: 10, end_line: 10 })] }), opts);
    expect(res.findings?.[0]?.lines).toBe('10');
  });

  it('adds rationale and suggestion (clipped to 1200) with detail', () => {
    const long = 'x'.repeat(5000);
    const res = toRunResult(R(), REV({ findings: [finding({ rationale: long, suggestion: long })] }), { ...opts, detail: true });
    expect(res.findings?.[0]?.rationale).toHaveLength(1200);
    expect(res.findings?.[0]?.suggestion).toHaveLength(1200);
    const none = toRunResult(R(), REV({ findings: [finding({ suggestion: null })] }), { ...opts, detail: true });
    expect(none.findings?.[0]?.suggestion).toBeNull();
  });

  it('clips titles to 200 and summary to 400', () => {
    const res = toRunResult(R(), REV({ summary: 's'.repeat(900), findings: [finding({ title: 't'.repeat(900) })] }), opts);
    expect(res.findings?.[0]?.title).toHaveLength(200);
    expect(res.summary).toHaveLength(400);
  });

  const mixed = (): ReviewRecord =>
    REV({
      findings: [
        finding({ id: 's1', severity: 'SUGGESTION', file: 'a.ts', start_line: 1, end_line: 1 }),
        finding({ id: 'w1', severity: 'WARNING', file: 'b.ts', start_line: 5, end_line: 5 }),
        finding({ id: 'c2', severity: 'CRITICAL', file: 'b.ts', start_line: 9, end_line: 9 }),
        finding({ id: 'c1', severity: 'CRITICAL', file: 'a.ts', start_line: 9, end_line: 9 }),
        finding({ id: 'c0', severity: 'CRITICAL', file: 'a.ts', start_line: 2, end_line: 2 }),
      ],
    });

  it('sorts by severity, file, start line', () => {
    const ids = toRunResult(R(), mixed(), opts).findings?.map((f) => f.id);
    expect(ids).toEqual(['c0', 'c1', 'c2', 'w1', 's1']);
  });

  it('filters by min_severity but counts before filtering', () => {
    const crit = toRunResult(R(), mixed(), { ...opts, minSeverity: 'CRITICAL' });
    expect(crit.findings?.map((f) => f.id)).toEqual(['c0', 'c1', 'c2']);
    expect(crit.total).toBe(3);
    expect(crit.counts).toEqual({ CRITICAL: 3, WARNING: 1, SUGGESTION: 1 });
    expect(toRunResult(R(), mixed(), { ...opts, minSeverity: 'WARNING' }).total).toBe(4);
    expect(toRunResult(R(), mixed(), { ...opts, minSeverity: 'SUGGESTION' }).total).toBe(5);
  });

  it('pages with limit/offset and next_offset', () => {
    const p1 = toRunResult(R(), mixed(), { ...opts, limit: 2 });
    expect(p1.findings?.map((f) => f.id)).toEqual(['c0', 'c1']);
    expect(p1.next_offset).toBe(2);
    const p3 = toRunResult(R(), mixed(), { ...opts, limit: 2, offset: 4 });
    expect(p3.findings?.map((f) => f.id)).toEqual(['s1']);
    expect(p3.next_offset).toBeNull();
  });

  it('excludes dismissed findings and counts them', () => {
    const res = toRunResult(
      R(),
      REV({ findings: [finding(), finding({ id: 'f-2', dismissed_at: '2026-11-30T11:00:00Z' })] }),
      opts,
    );
    expect(res.total).toBe(1);
    expect(res.dismissed).toBe(1);
    expect(toRunResult(R(), REV(), opts).dismissed).toBeUndefined();
  });

  it('reports non-done statuses without findings', () => {
    const running = toRunResult(R({ status: 'running' }), undefined, opts);
    expect(running).toMatchObject({ status: 'running' });
    expect(running.findings).toBeUndefined();
    expect(running.hint).toContain('get_findings');
    const failed = toRunResult(R({ status: 'failed', error: 'boom' }), undefined, opts);
    expect(failed).toMatchObject({ status: 'failed', error: 'boom' });
    expect(failed.hint).toContain('Next:');
    const cancelled = toRunResult(R({ status: 'cancelled' }), undefined, opts);
    expect(cancelled.hint).toContain('run_agent_on_pr');
  });
});

describe('selectLatestPerAgent', () => {
  it('picks the newest run per agent and skips agent_id null', () => {
    const runs = [
      R({ run_id: 'a-new', agent_id: UUID_A, ran_at: '2026-11-30T12:00:00Z' }),
      R({ run_id: 'a-old', agent_id: UUID_A, ran_at: '2026-11-30T09:00:00Z' }),
      R({ run_id: 'b', agent_id: UUID_B, ran_at: '2026-11-30T08:00:00Z' }),
      R({ run_id: 'orphan', agent_id: null }),
    ];
    expect(selectLatestPerAgent(runs).map((r) => r.run_id)).toEqual(['a-new', 'b']);
    expect(selectLatestPerAgent(runs, UUID_B).map((r) => r.run_id)).toEqual(['b']);
    expect(selectLatestPerAgent([], UUID_A)).toEqual([]);
  });
});

describe('drillDownHint', () => {
  const done = (findings: unknown[]) => toRunResult(R(), REV({ findings }), opts);
  it('points to CRITICAL detail when a critical exists', () => {
    expect(drillDownHint(done([finding()]))).toContain("min_severity:'CRITICAL', detail:true");
  });
  it('points to general detail with only lower severities', () => {
    const hint = drillDownHint(done([finding({ severity: 'WARNING' })]));
    expect(hint).toContain('detail:true');
    expect(hint).not.toContain('CRITICAL');
  });
  it('has no hint with zero findings or non-done runs', () => {
    expect(drillDownHint(done([]))).toBeUndefined();
    expect(drillDownHint(toRunResult(R({ status: 'running' }), undefined, opts))).toBeUndefined();
  });
});
