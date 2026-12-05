import { describe, it, expect, vi } from 'vitest';
import type { GitHubClient } from '@devdigest/shared';
import { GitHubLinkedIssueReader, type IssueRef } from '../src/modules/brief/infrastructure/linked-issue-reader.js';

const REPO = { owner: 'Acme', name: 'App' };

function make(opts: {
  closing?: { owner: string; name: string; number: number }[];
  refs?: IssueRef[];
  issues?: Record<number, { title: string; body: string | null; is_pull_request: boolean }>;
  fail?: boolean;
}) {
  const getIssue = vi.fn(async (_r: unknown, n: number) => {
    if (opts.fail) throw new Error('boom');
    const i = opts.issues?.[n];
    if (!i) throw new Error('404');
    return i;
  });
  const gh = { listClosingIssues: async () => opts.closing ?? [], getIssue } as unknown as GitHubClient;
  return {
    reader: new GitHubLinkedIssueReader({ github: async () => gh, issueRefs: () => opts.refs ?? [] }),
    getIssue,
  };
}

describe('GitHubLinkedIssueReader (AC8, UT2)', () => {
  it('prefers a GitHub-confirmed closing issue over a referenced one', async () => {
    const { reader } = make({
      closing: [{ owner: 'acme', name: 'app', number: 2 }],
      refs: [{ owner: 'Acme', name: 'App', number: 1, relation: 'referenced' }],
      issues: { 1: { title: 'one', body: 'b', is_pull_request: false }, 2: { title: 'two', body: null, is_pull_request: false } },
    });
    expect(await reader.firstLinked(REPO, 5, 'x')).toEqual({ ref: '#2', title: 'two', body: '' });
  });

  it('never fetches another repo', async () => {
    const { reader, getIssue } = make({ refs: [{ owner: 'evil', name: 'private', number: 9, relation: 'closing' }] });
    expect(await reader.firstLinked(REPO, 5, 'x')).toBeNull();
    expect(getIssue).not.toHaveBeenCalled();
  });

  it('skips a PR-typed issue and takes the next one', async () => {
    const { reader } = make({
      refs: [
        { owner: 'Acme', name: 'App', number: 1, relation: 'closing' },
        { owner: 'Acme', name: 'App', number: 2, relation: 'referenced' },
      ],
      issues: { 1: { title: 'pr', body: '', is_pull_request: true }, 2: { title: 'two', body: 'b', is_pull_request: false } },
    });
    expect((await reader.firstLinked(REPO, 5, 'x'))?.ref).toBe('#2');
  });

  it('returns null on a GitHub failure', async () => {
    const { reader } = make({ refs: [{ owner: 'Acme', name: 'App', number: 1, relation: 'closing' }], fail: true });
    expect(await reader.firstLinked(REPO, 5, 'x')).toBeNull();
  });
});
