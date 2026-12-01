import { describe, it, expect } from 'vitest';
import {
  degradedOf,
  gateFor,
  groupDownstream,
  isTestPath,
  statsOf,
  summarize,
} from '../src/modules/blast/domain/policies.js';
import type { RawBlast } from '../src/modules/blast/domain/types.js';

const caller = (file: string, via: string, line: number, rank: number, symbol = 'fn') => ({
  file,
  symbol,
  viaSymbol: via,
  line,
  rank,
});

const raw = (over: Partial<RawBlast> = {}): RawBlast => ({
  changedSymbols: [
    { name: 'rateLimit', file: 'src/middleware/ratelimit.ts', kind: 'function' },
    { name: 'bucketKey', file: 'src/middleware/ratelimit.ts', kind: 'function' },
  ],
  callers: [
    caller('src/api/public/index.ts', 'rateLimit', 23, 0.9, 'publicRouter'),
    caller('src/api/public/webhooks.ts', 'rateLimit', 45, 0.5, 'webhookHandler'),
    caller('src/api/public/health.ts', 'bucketKey', 11, 0.2, 'healthCheck'),
  ],
  impactedEndpoints: [],
  factsByFile: {
    'src/api/public/index.ts': { endpoints: ['GET /api/public/items'], crons: [] },
    'src/api/public/webhooks.ts': { endpoints: ['POST /api/public/webhooks'], crons: ['reset (hourly)'] },
    'src/api/public/health.ts': { endpoints: ['GET /api/public/health'], crons: [] },
  },
  ...over,
});

describe('isTestPath', () => {
  it('matches test/ segments, *.test.ts and *.test.tsx only', () => {
    expect(isTestPath('server/test/x.test.ts')).toBe(true);
    expect(isTestPath('client/src/components/Run/RunHistory.test.tsx')).toBe(true);
    expect(isTestPath('client/src/components/Run/RunHistory.tsx')).toBe(false);
    expect(isTestPath('src/a.test.tsx.snap')).toBe(false);
    expect(isTestPath('test/y.ts')).toBe(true);
    expect(isTestPath('a/b.it.test.ts')).toBe(true);
    expect(isTestPath('src/testing/z.ts')).toBe(false);
    expect(isTestPath('src/latest.ts')).toBe(false);
  });
});

describe('groupDownstream', () => {
  it('groups flat callers per changed symbol with per-group endpoints and crons', () => {
    const g = groupDownstream(raw());
    expect(g.map((x) => x.symbol)).toEqual(['rateLimit', 'bucketKey']);
    expect(g[0]!.callers.map((c) => c.name)).toEqual(['publicRouter', 'webhookHandler']);
    expect(g[0]!.endpoints).toEqual(['GET /api/public/items', 'POST /api/public/webhooks']);
    expect(g[0]!.crons).toEqual(['reset (hourly)']);
    expect(g[1]!.endpoints).toEqual(['GET /api/public/health']);
    expect(g[1]!.crons).toEqual([]);
  });

  it('drops a caller in the declaring file', () => {
    const g = groupDownstream(
      raw({ callers: [caller('src/middleware/ratelimit.ts', 'rateLimit', 3, 1), caller('src/a.ts', 'rateLimit', 1, 0.1)] }),
    );
    expect(g).toHaveLength(1);
    expect(g[0]!.callers.map((c) => c.file)).toEqual(['src/a.ts']);
  });

  it('drops test-file callers and never attributes their endpoints or crons', () => {
    const g = groupDownstream(
      raw({
        callers: [
          caller('server/test/x.test.ts', 'rateLimit', 1, 9),
          caller('test/y.ts', 'rateLimit', 1, 9),
          caller('a/b.it.test.ts', 'rateLimit', 1, 9),
          caller('src/testing/z.ts', 'rateLimit', 1, 1),
          caller('src/latest.ts', 'rateLimit', 1, 0.5),
        ],
        factsByFile: {
          'server/test/x.test.ts': { endpoints: ['GET /from-test'], crons: ['test-cron'] },
          'src/testing/z.ts': { endpoints: ['GET /z'], crons: [] },
        },
      }),
    );
    expect(g[0]!.callers.map((c) => c.file)).toEqual(['src/testing/z.ts', 'src/latest.ts']);
    expect(g[0]!.endpoints).toEqual(['GET /z']);
    expect(g[0]!.crons).toEqual([]);
  });

  it('dedupes file+line+name and omits symbols without callers', () => {
    const g = groupDownstream(
      raw({ callers: [caller('src/a.ts', 'rateLimit', 5, 1), caller('src/a.ts', 'rateLimit', 5, 1)] }),
    );
    expect(g).toHaveLength(1);
    expect(g[0]!.callers).toHaveLength(1);
  });

  it('orders callers by rank, file, line and groups by max rank, count, name', () => {
    const g = groupDownstream(
      raw({
        callers: [
          caller('src/b.ts', 'bucketKey', 1, 1),
          caller('src/a.ts', 'bucketKey', 9, 1),
          caller('src/a.ts', 'bucketKey', 2, 1, 'other'),
          caller('src/c.ts', 'rateLimit', 1, 1),
        ],
        factsByFile: {},
      }),
    );
    expect(g.map((x) => x.symbol)).toEqual(['bucketKey', 'rateLimit']);
    expect(g[0]!.callers.map((c) => `${c.file}:${c.line}`)).toEqual([
      'src/a.ts:2',
      'src/a.ts:9',
      'src/b.ts:1',
    ]);
  });

  it('applies the per-symbol cap as a second guard', () => {
    const callers = Array.from({ length: 5 }, (_, i) => caller(`src/f${i}.ts`, 'rateLimit', 1, 5 - i));
    const g = groupDownstream(raw({ callers, maxCallersPerSymbol: 3 }));
    expect(g[0]!.callers).toHaveLength(3);
  });
});

describe('gateFor', () => {
  it.each([
    [{ status: 'full' }, true, true, null],
    [{ status: 'partial' }, true, true, 'index_partial'],
    [{ status: 'failed' }, true, false, 'index_failed'],
    [{ status: 'degraded' }, true, false, 'no_data'],
    [{ status: 'degraded', degradedReason: 'repo_too_large' }, true, false, 'repo_too_large'],
    [{ status: 'full' }, false, false, 'flag_off'],
  ] as const)('%j enabled=%s', (state, enabled, call, reason) => {
    expect(gateFor(state, enabled)).toEqual({ call, reason });
  });
});

describe('degradedOf / stats / summary', () => {
  it('combines gate and facade reasons', () => {
    expect(degradedOf(null, {})).toEqual({ degraded: false, reason: null });
    expect(degradedOf('index_partial', {})).toEqual({ degraded: true, reason: 'index_partial' });
    expect(degradedOf(null, { degraded: true, reason: 'no_data' })).toEqual({ degraded: true, reason: 'no_data' });
    expect(degradedOf(null, { degraded: true })).toEqual({ degraded: true, reason: 'no_data' });
  });

  it('counts distinct endpoints and crons and builds the summary', () => {
    const r = raw();
    const g = groupDownstream(r);
    const stats = statsOf(r.changedSymbols, g);
    expect(stats).toEqual({ symbols: 2, callers: 3, endpoints: 3, crons: 1 });
    expect(summarize(stats, false)).toBe('2 changed symbols → 3 callers, 3 endpoints, 1 cron');
    expect(summarize(stats, true)).toBe(
      '2 changed symbols → 3 callers, 3 endpoints, 1 cron (index partial)',
    );
  });
});
