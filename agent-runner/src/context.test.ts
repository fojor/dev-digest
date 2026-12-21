import { describe, it, expect } from 'vitest';
import { resolvePrContext } from './context.js';

const HEAD_SHA = 'a'.repeat(40);

function ctx(repository: string, headRepo: unknown) {
  const payload = JSON.stringify({
    pull_request: { number: 7, title: 't', body: 'b', head: { sha: HEAD_SHA, repo: headRepo } },
  });
  const readFile = (() => payload) as unknown as typeof import('node:fs').readFileSync;
  return resolvePrContext({ GITHUB_REPOSITORY: repository, GITHUB_EVENT_PATH: '/event.json' }, readFile);
}

describe('resolvePrContext isFork', () => {
  // Regression: the head repo's `fork` flag is true for every PR in a repo that is itself a fork.
  it('is false for a same-repo PR even when the target repo is itself a fork', () => {
    expect(ctx('fojor/dev-digest', { full_name: 'fojor/dev-digest', fork: true }).isFork).toBe(false);
  });

  it('is true when the head lives in another repository', () => {
    expect(ctx('fojor/dev-digest', { full_name: 'alice/dev-digest', fork: true }).isFork).toBe(true);
  });

  it('is true when the head repository was deleted (null)', () => {
    expect(ctx('fojor/crm', null).isFork).toBe(true);
  });
});
