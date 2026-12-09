import { describe, it, expect } from 'vitest';
import { ReviewService } from '../src/modules/reviews/application/service.js';
import { FindingNotFound } from '../src/modules/reviews/domain/errors.js';

const finding = {
  id: 'f1',
  reviewId: 'r1',
  file: 'src/a.ts',
  startLine: 3,
  endLine: 4,
  severity: 'major',
  category: 'bug',
  title: 'T',
  rationale: 'R',
  acceptedAt: new Date(1),
  dismissedAt: null,
  skillId: 'sk1',
};
const review = { id: 'r1', agentId: 'a1' };
const pull = {
  id: 'p1',
  workspaceId: 'w1',
  repoId: 'repo1',
  number: 7,
  title: 'PR',
  body: 'body',
  base: 'main',
  headSha: 'abc',
};

function setup(opts: { gitThrows?: boolean } = {}) {
  const prFiles = [{ path: 'src/a.ts', patch: '@@ -1 +1 @@\n-a\n+b', additions: 1, deletions: 1 }];
  const service = new ReviewService({
    repo: {
      findingContext: async (id: string) => (id === 'f1' ? { finding, review, pull } : undefined),
      getRepo: async () => ({ owner: 'o', name: 'n' }),
      getPrFiles: async () => prFiles,
    } as never,
    agents: {} as never,
    runBus: {} as never,
    openRunLog: () => {
      throw new Error('unused');
    },
    parseDiff: (raw: string) => ({ raw, files: [] }),
    llmFor: () => Promise.reject(new Error('unused')),
    repoIntel: {} as never,
    git: {
      diff: async () => {
        if (opts.gitThrows) throw new Error('no clone');
        return { raw: 'GIT DIFF', files: [{ path: 'src/a.ts', additions: 1, deletions: 1, hunks: [] }] };
      },
    } as never,
  });
  return { service, prFiles };
}

describe('ReviewService.findingSource', () => {
  it('maps the finding, review agent, pull and repo; prefers the git diff', async () => {
    const { service } = setup();
    const src = await service.findingSource('w1', 'f1');
    expect(src.diffRaw).toBe('GIT DIFF');
    expect(src.finding).toMatchObject({ id: 'f1', file: 'src/a.ts', skillId: 'sk1', dismissedAt: null });
    expect(src.review).toEqual({ id: 'r1', agentId: 'a1' });
    expect(src.pull).toEqual({ number: 7, title: 'PR', body: 'body', base: 'main', headSha: 'abc' });
    expect(src.repo).toEqual({ owner: 'o', name: 'n' });
  });

  it('is scoped to the workspace and 404s on a missing finding', async () => {
    const { service } = setup();
    await expect(service.findingSource('w2', 'f1')).rejects.toBeInstanceOf(FindingNotFound);
    await expect(service.findingSource('w1', 'nope')).rejects.toBeInstanceOf(FindingNotFound);
  });

  it('falls back to pr_files when git throws, and returns a snapshot string', async () => {
    const { service, prFiles } = setup({ gitThrows: true });
    const src = await service.findingSource('w1', 'f1');
    expect(src.diffRaw).toContain('+++ b/src/a.ts');
    expect(src.diffRaw).toContain('+b');
    const before = src.diffRaw;
    prFiles[0]!.patch = '@@ -1 +1 @@\n-a\n+CHANGED';
    expect(src.diffRaw).toBe(before);
    expect((await service.findingSource('w1', 'f1')).diffRaw).toContain('+CHANGED');
  });
});
