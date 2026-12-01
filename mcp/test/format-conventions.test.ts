import { ConventionList } from '@devdigest/shared';
import { describe, expect, it } from 'vitest';
import { toConventionsResult } from '../src/format/conventions.js';
import { candidate } from './helpers/fixtures.js';

const list = (over: Record<string, unknown>) =>
  ConventionList.parse({ scan: { scanned_at: '2026-11-30T10:00:00Z', sample_count: 5 }, scanning: false, candidates: [], ...over });
const page = { limit: 30, offset: 0 };

describe('toConventionsResult', () => {
  it('returns accepted only, as {rule, category, evidence}', () => {
    const res = toConventionsResult(
      list({ candidates: [candidate(), candidate({ id: 'c-2', status: 'pending' }), candidate({ id: 'c-3', status: 'rejected' })] }),
      page,
    );
    expect(res.conventions).toEqual([{ rule: 'Use named exports', category: 'style', evidence: 'src/a.ts:3-5' }]);
    expect(res).toMatchObject({ total: 1, pending: 1, scanning: false, next_offset: null });
    expect(res.hint).toBeUndefined();
  });

  it('hints when never scanned', () => {
    const res = toConventionsResult(list({ scan: null }), page);
    expect(res.scan).toBeNull();
    expect(res.hint).toContain('Never scanned');
    expect(res.hint).toContain('Next:');
  });

  it('hints while scanning', () => {
    const res = toConventionsResult(list({ scanning: true }), page);
    expect(res.hint).toContain('scan is running');
  });

  it('hints with the pending count when scanned with 0 accepted', () => {
    const res = toConventionsResult(list({ candidates: [candidate({ status: 'pending' }), candidate({ id: 'c-2', status: 'pending' })] }), page);
    expect(res.total).toBe(0);
    expect(res.hint).toContain('2 pending');
  });

  it('pages with next_offset', () => {
    const many = [1, 2, 3].map((n) => candidate({ id: `c-${n}`, rule: `rule ${n}` }));
    const p1 = toConventionsResult(list({ candidates: many }), { limit: 2, offset: 0 });
    expect(p1.conventions.map((c) => c.rule)).toEqual(['rule 1', 'rule 2']);
    expect(p1.next_offset).toBe(2);
    const p2 = toConventionsResult(list({ candidates: many }), { limit: 2, offset: 2 });
    expect(p2.conventions.map((c) => c.rule)).toEqual(['rule 3']);
    expect(p2.next_offset).toBeNull();
  });
});
