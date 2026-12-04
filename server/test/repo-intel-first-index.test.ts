import { describe, it, expect } from 'vitest';
import { isFirstCompletedIndex, registerIndexJobHandlers } from '../src/modules/repo-intel/indexing.js';
import { INDEX_JOB_KIND, REFRESH_JOB_KIND } from '../src/modules/_shared/job-kinds.js';
import type { IndexResult, IndexState } from '../src/modules/repo-intel/types.js';
import type { FirstIndexCompleted } from '../src/modules/_shared/domain/index-events.js';

const SHA = 'a'.repeat(40);
const state = (over: Partial<IndexState> = {}): IndexState => ({
  repoId: 'r1',
  status: 'full',
  filesIndexed: 5,
  filesSkipped: 0,
  durationMs: 1,
  lastIndexedSha: SHA,
  indexerVersion: 1,
  updatedAt: new Date(),
  ...over,
});

describe('isFirstCompletedIndex', () => {
  it('null → full with a sha is first', () => {
    expect(isFirstCompletedIndex(null, state())).toBe(true);
  });

  it('a no_clone degraded row with sha "" → partial with a sha is first', () => {
    const before = state({ status: 'degraded', lastIndexedSha: '', filesIndexed: 0 });
    expect(isFirstCompletedIndex(before, state({ status: 'partial' }))).toBe(true);
  });

  it('E10: full → full (a sync) is not first', () => {
    expect(isFirstCompletedIndex(state(), state({ lastIndexedSha: 'b'.repeat(40) }))).toBe(false);
  });

  it('E22: a docs-only first index counts, the later index with files does not', () => {
    const docsOnly = state({ status: 'partial', filesIndexed: 0 });
    expect(isFirstCompletedIndex(null, docsOnly)).toBe(true);
    expect(isFirstCompletedIndex(docsOnly, state())).toBe(false);
  });

  it('failed or empty-sha results are not first', () => {
    expect(isFirstCompletedIndex(null, state({ status: 'failed' }))).toBe(false);
    expect(isFirstCompletedIndex(null, state({ lastIndexedSha: '' }))).toBe(false);
    expect(isFirstCompletedIndex(null, null)).toBe(false);
  });
});

describe('registerIndexJobHandlers wrapper', () => {
  function setup(withEvents: boolean, throwOnEmit = false) {
    const handlers = new Map<string, (payload: unknown) => Promise<void>>();
    let current: IndexState | null = null;
    const emitted: FirstIndexCompleted[] = [];
    const result = {} as IndexResult;
    const run = async () => {
      current = state();
      return result;
    };
    registerIndexJobHandlers(
      { register: (kind, h) => void handlers.set(kind, h as (p: unknown) => Promise<void>) },
      { indexRepo: run, refreshIndex: run, resyncRepo: run },
      withEvents
        ? {
            state: async () => current,
            emit: (e) => {
              if (throwOnEmit) throw new Error('listener bus broke');
              emitted.push(e);
            },
          }
        : undefined,
    );
    return { handlers, emitted };
  }

  it('AC26: emits exactly once across INDEX then REFRESH for a new repo', async () => {
    const { handlers, emitted } = setup(true);
    await handlers.get(INDEX_JOB_KIND)!({ repoId: 'r1' });
    await handlers.get(REFRESH_JOB_KIND)!({ repoId: 'r1' });
    expect(emitted).toEqual([{ repoId: 'r1', sha: SHA, filesIndexed: 5 }]);
  });

  it('emits nothing when no events are wired', async () => {
    const { handlers, emitted } = setup(false);
    await handlers.get(INDEX_JOB_KIND)!({ repoId: 'r1' });
    expect(emitted).toEqual([]);
  });

  it('a failing emit never fails the job', async () => {
    const { handlers } = setup(true, true);
    await expect(handlers.get(INDEX_JOB_KIND)!({ repoId: 'r1' })).resolves.toBeUndefined();
  });
});
