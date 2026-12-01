import { describe, expect, it } from 'vitest';
import { fitConventionsToBudget, fitToBudget } from '../src/format/budget.js';
import type { FindingRow, RunResult } from '../src/format/findings.js';

const row = (n: number, size = 100): FindingRow => ({
  id: `f-${n}`, severity: 'WARNING', category: 'bug', file: 'a.ts', lines: '1', title: 'x'.repeat(size),
});
const runOf = (id: string, count: number, size?: number): RunResult => ({
  run_id: id, agent_id: id, agent: id, status: 'done', ran_at: null,
  findings: Array.from({ length: count }, (_, i) => row(i, size)), next_offset: null,
});

describe('fitToBudget', () => {
  it('returns the same object when under budget', () => {
    const r = { runs: [runOf('a', 2)] };
    expect(fitToBudget(r)).toBe(r);
  });

  it('drops rows from the last run first and sets next_offset and truncated', () => {
    const r = { runs: [runOf('a', 10), runOf('b', 10)] };
    const full = JSON.stringify(r).length;
    const out = fitToBudget(r, full - 500);
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(full - 500);
    expect(out.truncated).toBe(true);
    expect(out.runs[0]?.findings).toHaveLength(10);
    expect(out.runs[0]?.next_offset).toBeNull();
    const b = out.runs[1];
    expect(b?.findings?.length).toBeLessThan(10);
    expect(b?.next_offset).toBe(b?.findings?.length);
    expect(r.runs[1]?.findings).toHaveLength(10); // input is not mutated
  });

  it('handles a single RunResult and a paging offset', () => {
    const r = runOf('a', 20, 200);
    const out = fitToBudget(r, 1000, 40);
    expect(out.truncated).toBe(true);
    expect(out.next_offset).toBe(40 + (out.findings?.length ?? 0));
  });

  it('spills into earlier runs when the last is empty', () => {
    const r = { runs: [runOf('a', 20, 200), runOf('b', 0)] };
    const out = fitToBudget(r, 1500);
    expect(out.runs[0]?.findings?.length).toBeLessThan(20);
    expect(out.runs[0]?.next_offset).toBe(out.runs[0]?.findings?.length);
  });

  it('default budget is 30,000 chars', () => {
    const out = fitToBudget({ runs: [runOf('a', 50, 1000)] });
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(30_000);
    expect(out.truncated).toBe(true);
  });

  it('never exceeds the limit by the size of the added markers (hard limit)', () => {
    for (const limit of [3_000, 3_017, 3_033, 3_050]) {
      const out = fitToBudget({ runs: [runOf('a', 20, 150), runOf('b', 20, 150)] }, limit, 100);
      expect(JSON.stringify(out).length).toBeLessThanOrEqual(limit);
    }
  });
});

describe('fitConventionsToBudget', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ rule: `${i}:${'r'.repeat(1000)}`, category: 'style', evidence: 'a.ts:1-2' }));
  const result = (n: number) => ({ repo: 'acme/api', scan: null, scanning: false, total: n, pending: 0, conventions: rows(n), next_offset: null as number | null });

  it('returns the same object when it fits', () => {
    const r = result(3);
    expect(fitConventionsToBudget(r)).toBe(r);
  });

  it('trims trailing rows within 30,000 chars, sets truncated and next_offset honouring the offset', () => {
    const out = fitConventionsToBudget(result(100), undefined, 7);
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(30_000);
    expect(out.truncated).toBe(true);
    expect(out.conventions.length).toBeGreaterThan(0);
    expect(out.conventions.length).toBeLessThan(100);
    expect(out.next_offset).toBe(7 + out.conventions.length);
    expect(out.conventions[0]?.rule.startsWith('0:')).toBe(true);
  });
});
