import { describe, it, expect } from 'vitest';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';
import { MAX_CALLERS_PER_SYMBOL } from '../src/modules/repo-intel/constants.js';

/** The persistent blast path caps callers PER changed symbol, not in total. */
function build(): RepoIntelService {
  const callerFile = (sym: string, i: number) => `src/callers/${sym}-${i}.ts`;
  const callers = [
    ...Array.from({ length: 25 }, (_, i) => ({
      fromPath: callerFile('A', i),
      line: 10 + i,
      toSymbol: 'A',
      rank: 100 - i,
    })),
    ...Array.from({ length: 3 }, (_, i) => ({
      fromPath: callerFile('B', i),
      line: 5,
      toSymbol: 'B',
      rank: 50 - i,
    })),
  ];
  return new RepoIntelService({
    enabled: true,
    repository: {
      tryGetIndexState: async () => ({ status: 'full', lastIndexedSha: 'abc' }),
      getSymbolRows: async (_repo: string, paths: string[]) =>
        paths.includes('src/changed.ts')
          ? [
              { path: 'src/changed.ts', name: 'A', kind: 'function', line: 1 },
              { path: 'src/changed.ts', name: 'B', kind: 'function', line: 20 },
            ]
          : [],
      getResolvedCallers: async () => callers,
      getFileFacts: async () => [],
    } as never,
    codeIndex: {} as never,
    git: {} as never,
    depgraph: {} as never,
    tokenizer: {} as never,
    jobs: { register: () => {} },
  });
}

describe('repo-intel blast — per-symbol caller cap', () => {
  it('keeps the top N callers of each symbol, ordered by rank', async () => {
    const r = await build().getBlastRadius('r1', ['src/changed.ts']);
    const a = r.callers.filter((c) => c.viaSymbol === 'A');
    const b = r.callers.filter((c) => c.viaSymbol === 'B');
    expect(a).toHaveLength(MAX_CALLERS_PER_SYMBOL);
    expect(b).toHaveLength(3);
    expect(a.map((c) => c.rank)).toEqual([...a.map((c) => c.rank)].sort((x, y) => y - x));
    expect(r.maxCallersPerSymbol).toBe(MAX_CALLERS_PER_SYMBOL);
    expect(r.maxCallersPerSymbol).toBe(20);
  });
});
