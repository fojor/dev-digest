import { describe, it, expect } from 'vitest';
import { PriorPrsService } from '../src/modules/blast/application/prior-prs.service.js';
import { PullNotFound } from '../src/modules/blast/domain/errors.js';
import {
  MAX_PRIOR_PRS,
  buildHistory,
  noteExcerpt,
  pickHistoryPaths,
  type PathHistory,
} from '../src/modules/blast/domain/history.js';
import type { BlastRepository } from '../src/modules/blast/domain/ports.js';

const pr = (number: number, mergedAt: string | null, body: string | null = null) => ({
  number,
  title: `PR ${number}`,
  author: 'dev',
  mergedAt,
  body,
});

describe('buildHistory', () => {
  it('merges across paths, unions overlap, excludes the current and unmerged PRs', () => {
    const perPath: PathHistory[] = [
      { path: 'b.ts', pulls: [pr(1, '2026-01-01T00:00:00Z'), pr(9, '2026-02-01T00:00:00Z'), pr(3, null)] },
      { path: 'a.ts', pulls: [pr(1, '2026-01-01T00:00:00Z'), pr(2, '2026-03-01T00:00:00Z')] },
    ];
    const out = buildHistory(perPath, 9);
    expect(out.map((p) => p.number)).toEqual([2, 1]);
    expect(out.find((p) => p.number === 1)!.filesOverlap).toEqual(['a.ts', 'b.ts']);
  });

  it('sorts newest first (ties by number) and caps the list', () => {
    const pulls = Array.from({ length: 8 }, (_, i) => pr(i + 1, `2026-01-0${(i % 4) + 1}T00:00:00Z`));
    const out = buildHistory([{ path: 'a.ts', pulls }], 99);
    expect(out).toHaveLength(MAX_PRIOR_PRS);
    expect(out.map((p) => p.number)).toEqual([8, 4, 7, 3, 6]);
  });
});

describe('noteExcerpt', () => {
  it('returns "" for a missing body', () => {
    expect(noteExcerpt(null)).toBe('');
    expect(noteExcerpt('   \n\n ')).toBe('');
  });
  it('strips comments, images and tags and keeps the first paragraph', () => {
    const body = '<!-- template -->\n\n![shot](http://x/y.png)\n\n<b>Fixes</b> the\nlimiter   bug.\n\nSecond paragraph.';
    expect(noteExcerpt(body)).toBe('Fixes the limiter bug.');
  });
  it('skips markdown headings and takes the first prose paragraph', () => {
    expect(noteExcerpt('## What & why\n\nAdds the **rate limiter**.\n\n## Demo')).toBe('Adds the **rate limiter**.');
    expect(noteExcerpt('## Summary\nRenames the `versions` routes.')).toBe('Renames the `versions` routes.');
    expect(noteExcerpt('## Only a heading')).toBe('');
    expect(noteExcerpt('https://github.com/user-attachments/assets/1 https://x.y/2\n\nReal text.')).toBe('Real text.');
    expect(noteExcerpt('#hashtag-like start stays')).toBe('#hashtag-like start stays');
  });
  it('truncates with an ellipsis', () => {
    const out = noteExcerpt('x'.repeat(500));
    expect(out).toHaveLength(240);
    expect(out.endsWith('…')).toBe(true);
  });
});

describe('pickHistoryPaths', () => {
  it('takes the top 10 by churn, ties by path', () => {
    const files = Array.from({ length: 12 }, (_, i) => ({ path: `f${String(i).padStart(2, '0')}.ts`, additions: i, deletions: 0 }));
    files.push({ path: 'a.ts', additions: 5, deletions: 6 });
    const paths = pickHistoryPaths(files);
    expect(paths).toHaveLength(10);
    expect(paths[0]).toBe('a.ts');
    expect(paths[1]).toBe('f11.ts');
    expect(paths).not.toContain('f00.ts');
  });
  it('puts files that existed before the PR (with deletions) ahead of new files', () => {
    const files = [
      { path: 'new-big.ts', additions: 900, deletions: 0 },
      { path: 'old-small.ts', additions: 2, deletions: 1 },
    ];
    expect(pickHistoryPaths(files)).toEqual(['old-small.ts', 'new-big.ts']);
  });
});

describe('PriorPrsService', () => {
  const repo = (found: boolean): BlastRepository => ({
    findPull: async () => (found ? { id: 'p', repoId: 'r', number: 7, headSha: 'h', owner: 'o', name: 'n' } : undefined),
    changedFiles: async () => [{ path: 'a.ts', additions: 1, deletions: 1 }],
  });

  it('unknown PR -> PullNotFound', async () => {
    const svc = new PriorPrsService({ repo: repo(false), source: { mergedPullsForPaths: async () => [] } });
    await expect(svc.forPull('w', 'p')).rejects.toBeInstanceOf(PullNotFound);
  });

  it('asks the source for the picked paths and drops the current PR', async () => {
    const seen: unknown[] = [];
    const svc = new PriorPrsService({
      repo: repo(true),
      source: {
        mergedPullsForPaths: async (r, paths, n) => {
          seen.push([r, paths, n]);
          return [{ path: 'a.ts', pulls: [pr(7, '2026-01-01T00:00:00Z'), pr(5, '2026-01-02T00:00:00Z')] }];
        },
      },
    });
    const out = await svc.forPull('w', 'p');
    expect(out.map((p) => p.number)).toEqual([5]);
    expect(seen).toEqual([[{ owner: 'o', name: 'n' }, ['a.ts'], 10]]);
  });

  it('propagates source errors', async () => {
    const svc = new PriorPrsService({
      repo: repo(true),
      source: { mergedPullsForPaths: async () => Promise.reject(new Error('boom')) },
    });
    await expect(svc.forPull('w', 'p')).rejects.toThrow('boom');
  });
});
