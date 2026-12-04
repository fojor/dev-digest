import { describe, expect, it } from 'vitest';
import { PrBlastRadius } from '@devdigest/shared';
import { fitBlastToBudget, MAX_CHANGED_SYMBOLS, toBlastResult } from '../src/format/blast.js';
import { blast } from './helpers/fixtures.js';

const parse = (over: Record<string, unknown> = {}) => PrBlastRadius.parse(blast(over));

describe('toBlastResult', () => {
  it('caps changed symbols with a total and omits facts_by_file', () => {
    const symbols = Array.from({ length: 60 }, (_, i) => ({ name: `s${i}`, file: 'a.ts', kind: 'function' }));
    const out = toBlastResult('acme/api', 3, parse({ changed_symbols: symbols }));
    expect(out.changed_symbols).toHaveLength(MAX_CHANGED_SYMBOLS);
    expect(out.changed_symbols_total).toBe(60);
    expect('facts_by_file' in out).toBe(false);
  });
});

describe('fitBlastToBudget', () => {
  it('drops trailing downstream entries and marks the result truncated', () => {
    const downstream = Array.from({ length: 40 }, (_, i) => ({
      symbol: `sym${i}`,
      callers: Array.from({ length: 20 }, (_, j) => ({ name: `caller${j}`, file: `src/${'d'.repeat(40)}${j}.ts`, line: j + 1 })),
      endpoints_affected: [],
      crons_affected: [],
    }));
    const out = toBlastResult('acme/api', 3, parse({ downstream }));
    const fit = fitBlastToBudget(out, 5000);
    expect(JSON.stringify(fit).length).toBeLessThanOrEqual(5000);
    expect(fit.truncated).toBe(true);
    expect(fit.downstream_total).toBe(40);
    expect(fit.downstream.length).toBeLessThan(40);
    expect(fit.downstream[0]?.symbol).toBe('sym0');
  });

  it('returns a small result untouched', () => {
    const out = toBlastResult('acme/api', 3, parse());
    expect(fitBlastToBudget(out)).toBe(out);
  });
});
