import { describe, it, expect, afterEach, vi } from 'vitest';
import { zipSync } from 'fflate';
import { OctokitGitHubClient } from '../src/adapters/github/octokit.js';
import { ExternalServiceError } from '../src/platform/errors.js';

const API = 'https://api.github.com';
const repo = { owner: 'o', name: 'r' };

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response>;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

/** Serve a fake GitHub API: `routes` keys are "METHOD /path". */
function stub(routes: Record<string, Handler>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const req = input instanceof Request ? input : null;
    const url = new URL(req ? req.url : String(input));
    const method = (req?.method ?? init.method ?? 'GET').toUpperCase();
    const raw = req ? await req.text() : typeof init.body === 'string' ? init.body : '';
    // Octokit encodes `/` inside ref names as %2F.
    const path = decodeURIComponent(url.pathname);
    calls.push({ method, path, body: raw ? JSON.parse(raw) : undefined });
    const handler = routes[`${method} ${path}`];
    if (!handler) return json({ message: `no route ${method} ${path}` }, 404);
    return handler(url, init);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const client = () => new OctokitGitHubClient('t');

describe('OctokitGitHubClient CI methods', () => {
  it('AC14: findOpenPr returns the PR number', async () => {
    stub({
      'GET /repos/o/r/pulls': () =>
        json([{ html_url: 'https://github.com/o/r/pull/7', number: 7 }]),
    });
    expect(await client().findOpenPr(repo, 'devdigest/ci')).toEqual({
      url: 'https://github.com/o/r/pull/7',
      number: 7,
    });
  });

  it('AC13: openPullRequest returns url and number', async () => {
    stub({
      'POST /repos/o/r/pulls': () =>
        json({ html_url: 'https://github.com/o/r/pull/9', number: 9 }, 201),
    });
    const out = await client().openPullRequest(repo, {
      title: 'T',
      head: 'devdigest/ci',
      base: 'main',
      body: 'b',
    });
    expect(out).toEqual({ url: 'https://github.com/o/r/pull/9', number: 9 });
  });

  it('AC13/AC42: commitFiles with resetToBase + deletePaths force-updates on the base head and deletes by null sha', async () => {
    const { calls } = stub({
      'GET /repos/o/r/git/ref/heads/devdigest/ci': () => json({ object: { sha: 'old' } }),
      'GET /repos/o/r/git/ref/heads/main': () => json({ object: { sha: 'basehead' } }),
      'GET /repos/o/r/git/commits/basehead': () => json({ sha: 'basehead', tree: { sha: 'basetree' } }),
      'POST /repos/o/r/git/trees': () => json({ sha: 'newtree' }, 201),
      'POST /repos/o/r/git/commits': () => json({ sha: 'newcommit' }, 201),
      'PATCH /repos/o/r/git/refs/heads/devdigest/ci': () => json({ ref: 'x' }),
    });
    await client().commitFiles(repo, {
      branch: 'devdigest/ci',
      base: 'main',
      message: 'm',
      files: [{ path: 'a.txt', contents: 'A' }],
      deletePaths: ['.devdigest/agents/old.yml'],
      resetToBase: true,
    });
    const tree = calls.find((c) => c.path.endsWith('/git/trees'))!.body as {
      base_tree: string;
      tree: { path: string; sha?: string | null; content?: string }[];
    };
    expect(tree.base_tree).toBe('basetree');
    expect(tree.tree).toContainEqual(expect.objectContaining({ path: 'a.txt', content: 'A' }));
    expect(tree.tree).toContainEqual(
      expect.objectContaining({ path: '.devdigest/agents/old.yml', sha: null }),
    );
    const commit = calls.find((c) => c.method === 'POST' && c.path.endsWith('/git/commits'))!
      .body as { parents: string[] };
    expect(commit.parents).toEqual(['basehead']);
    const patch = calls.find((c) => c.method === 'PATCH')!.body as { sha: string; force: boolean };
    expect(patch).toMatchObject({ sha: 'newcommit', force: true });
  });

  it('AC44/E21: secret names -> list on 200, null on 403', async () => {
    stub({
      'GET /repos/o/r/actions/secrets': () =>
        json({ total_count: 1, secrets: [{ name: 'OPENROUTER_API_KEY' }] }),
    });
    expect(await client().listActionsSecretNames(repo)).toEqual(['OPENROUTER_API_KEY']);
    stub({ 'GET /repos/o/r/actions/secrets': () => json({ message: 'Forbidden' }, 403) });
    expect(await client().listActionsSecretNames(repo)).toBeNull();
  });

  it('AC48: getRepoInfo maps default branch and visibility', async () => {
    stub({
      'GET /repos/o/r': () => json({ default_branch: 'trunk', visibility: 'public', private: false }),
    });
    expect(await client().getRepoInfo(repo)).toEqual({ defaultBranch: 'trunk', visibility: 'public' });
  });

  it('AC34: getPullState maps merged / closed / open', async () => {
    const cases: [object, string][] = [
      [{ state: 'closed', merged: true, merged_at: '2026-01-01T00:00:00Z' }, 'merged'],
      [{ state: 'closed', merged: false, merged_at: null }, 'closed'],
      [{ state: 'open', merged: false, merged_at: null }, 'open'],
    ];
    for (const [body, expected] of cases) {
      stub({ 'GET /repos/o/r/pulls/5': () => json(body) });
      expect(await client().getPullState(repo, 5)).toBe(expected);
    }
  });

  it('AC28/AC39: listWorkflowRuns maps pull_requests numbers and conclusion, oldest first', async () => {
    let query = '';
    stub({
      'GET /repos/o/r/actions/workflows/devdigest-review.yml/runs': (url) => {
        query = url.search;
        return json({
          total_count: 2,
          workflow_runs: [
            run(2, 'failure', '2026-02-02T00:00:00Z', [8]),
            run(1, 'success', '2026-02-01T00:00:00Z', [7]),
          ],
        });
      },
    });
    const out = await client().listWorkflowRuns(repo, 'devdigest-review.yml', {
      createdAfter: '2026-01-01T00:00:00Z',
      limit: 50,
    });
    expect(out.map((r) => r.id)).toEqual([1, 2]);
    expect(out[0]).toMatchObject({ prNumbers: [7], conclusion: 'success', repoFullName: 'o/r', headSha: 'sha1' });
    expect(out[1]).toMatchObject({ prNumbers: [8], conclusion: 'failure' });
    expect(query).toContain('event=pull_request');
    expect(query).toContain('status=completed');
    expect(decodeURIComponent(query)).toContain('created=>=2026-01-01T00:00:00Z');
  });

  it('AC29: an artifact reported larger than the cap is too_large without a download', async () => {
    const { calls } = stub({
      'GET /repos/o/r/actions/runs/3/artifacts': () =>
        json({
          total_count: 1,
          artifacts: [{ id: 11, name: 'devdigest-result', size_in_bytes: 2 * 1024 * 1024, expired: false }],
        }),
    });
    const out = await client().readRunArtifactFile(repo, 3, 'devdigest-result', 'devdigest-result.json', 1_048_576);
    expect(out).toEqual({ kind: 'too_large' });
    expect(calls.some((c) => c.path.includes('/zip'))).toBe(false);
  });

  it('AC29: reads the file out of the artifact zip; missing artifact -> missing', async () => {
    const zip = zipSync({ 'devdigest-result.json': new TextEncoder().encode('{"a":1}') });
    stub({
      'GET /repos/o/r/actions/runs/4/artifacts': () =>
        json({ total_count: 1, artifacts: [{ id: 12, name: 'devdigest-result', size_in_bytes: zip.length, expired: false }] }),
      'GET /repos/o/r/actions/artifacts/12/zip': () =>
        new Response(zip, { status: 200, headers: { 'content-type': 'application/zip' } }),
      'GET /repos/o/r/actions/runs/5/artifacts': () => json({ total_count: 0, artifacts: [] }),
    });
    expect(
      await client().readRunArtifactFile(repo, 4, 'devdigest-result', 'devdigest-result.json', 1_048_576),
    ).toEqual({ kind: 'ok', text: '{"a":1}' });
    expect(
      await client().readRunArtifactFile(repo, 5, 'devdigest-result', 'devdigest-result.json', 1_048_576),
    ).toEqual({ kind: 'missing' });
  });

  it('AC15/E4: a 403 keeps the GitHub message and status in ExternalServiceError details', async () => {
    stub({
      'GET /repos/o/r/git/ref/heads/devdigest/ci': () => json({ message: 'nope' }, 404),
      'GET /repos/o/r/git/ref/heads/main': () =>
        json({ message: 'Resource not accessible by personal access token (workflow scope)' }, 403),
    });
    const err = await client()
      .commitFiles(repo, { branch: 'devdigest/ci', base: 'main', message: 'm', files: [] })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExternalServiceError);
    const details = (err as ExternalServiceError).details as {
      status: number;
      githubMessage: string;
      rateLimited: boolean;
    };
    expect(details.status).toBe(403);
    expect(details.githubMessage).toContain('workflow');
    expect(details.rateLimited).toBe(false);
  });

  it('marks a 403 with x-ratelimit-remaining 0 as rateLimited', async () => {
    stub({
      'GET /repos/o/r': () => json({ message: 'rate limit' }, 403, { 'x-ratelimit-remaining': '0' }),
    });
    const err = await client().getRepoInfo(repo).catch((e: unknown) => e);
    expect(((err as ExternalServiceError).details as { rateLimited: boolean }).rateLimited).toBe(true);
  });

  it('getRunJobUrl finds the job by name', async () => {
    stub({
      'GET /repos/o/r/actions/runs/6/attempts/2/jobs': () =>
        json({
          total_count: 2,
          jobs: [
            { name: 'other', html_url: 'https://x/other' },
            { name: 'devdigest-review', html_url: 'https://x/job' },
          ],
        }),
    });
    expect(await client().getRunJobUrl(repo, 6, 2, 'devdigest-review')).toBe('https://x/job');
  });
});

function run(id: number, conclusion: string, createdAt: string, prs: number[]) {
  return {
    id,
    run_attempt: 1,
    status: 'completed',
    conclusion,
    head_sha: 'sha1',
    repository: { full_name: 'o/r' },
    pull_requests: prs.map((number) => ({ number })),
    html_url: `https://github.com/o/r/actions/runs/${id}`,
    created_at: createdAt,
    run_started_at: createdAt,
    updated_at: createdAt,
  };
}
