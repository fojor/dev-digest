import { describe, it, expect, afterEach, vi } from 'vitest';
import { OctokitGitHubClient } from '../src/adapters/github/octokit.js';

// Octokit uses globalThis.fetch: serve a fake GitHub API with Link-header pages.
const API = 'https://api.github.com';
const json = (body: unknown, link?: string) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json', ...(link ? { link } : {}) },
  });
const file = (i: number) => ({ filename: `src/f${i}.ts`, additions: 1, deletions: 0, patch: '@@' });
const commit = (i: number) => ({ sha: `s${i}`, commit: { message: 'm', author: { name: 'a', date: 'd' } } });
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, k) => from + k);

function fakeGitHub() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const page = Number(url.searchParams.get('page') ?? '1');
    const next = (p: number) => `<${url.origin}${url.pathname}?per_page=100&page=${p}>; rel="next"`;
    if (url.pathname.endsWith('/pulls/7')) {
      return json({
        number: 7, title: 't', user: { login: 'u' }, head: { ref: 'h', sha: 'sha' }, base: { ref: 'main' },
        additions: 138, deletions: 0, changed_files: 138, state: 'open', merged_at: null,
        created_at: 'c', updated_at: 'u', body: '',
      });
    }
    if (url.pathname.endsWith('/pulls/7/files')) {
      return page === 1 ? json(range(0, 100).map(file), next(2)) : json(range(100, 138).map(file));
    }
    if (url.pathname.endsWith('/pulls/7/commits')) {
      return page === 1 ? json(range(0, 100).map(commit), next(2)) : json(range(100, 120).map(commit));
    }
    return new Response('{}', { status: 404 });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OctokitGitHubClient.getPullRequest pagination', () => {
  it('reads every page of files and commits, not only the first 100', async () => {
    const fetchMock = fakeGitHub();
    vi.stubGlobal('fetch', fetchMock);
    const pr = await new OctokitGitHubClient('t').getPullRequest({ owner: 'o', name: 'r' }, 7);
    expect(pr.files_count).toBe(138);
    expect(pr.files).toHaveLength(138);
    expect(pr.files.at(-1)!.path).toBe('src/f137.ts');
    expect(pr.commits).toHaveLength(120);
    expect(fetchMock.mock.calls.some(([u]) => String(u).startsWith(`${API}/repos/o/r/pulls/7/files`) && String(u).includes('page=2'))).toBe(true);
  });
});
