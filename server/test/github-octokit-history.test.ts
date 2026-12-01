import { describe, it, expect, afterEach, vi } from 'vitest';
import { OctokitGitHubClient } from '../src/adapters/github/octokit.js';
import { ExternalServiceError } from '../src/platform/errors.js';

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OctokitGitHubClient.listMergedPullsForPaths', () => {
  it('sends paths as GraphQL variables and maps the associated PRs', async () => {
    const evil = 'src/a"b) { x } #.ts';
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      json({
        data: {
          repository: {
            defaultBranchRef: {
              target: {
                p0: {
                  nodes: [
                    {
                      associatedPullRequests: {
                        nodes: [
                          { number: 5, title: 'T', mergedAt: '2026-01-01T00:00:00Z', body: 'B', author: { login: 'ann' } },
                          { number: 6, title: 'U', mergedAt: null, body: null, author: null },
                        ],
                      },
                    },
                  ],
                },
                p1: { nodes: [] },
              },
            },
          },
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const out = await new OctokitGitHubClient('t').listMergedPullsForPaths({ owner: 'o', name: 'r' }, [evil, 'src/b.ts'], 10);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]![1]!;
    const body = JSON.parse(String(init.body)) as { query: string; variables: Record<string, unknown> };
    expect(String(fetchMock.mock.calls[0]![0])).toContain('/graphql');
    expect(body.variables).toMatchObject({ owner: 'o', name: 'r', n: 10, p0: evil, p1: 'src/b.ts' });
    expect(body.query).not.toContain('src/b.ts');
    expect(body.query).not.toContain('a"b');
    expect(body.query).toContain('p0: history(path: $p0');
    expect(body.query).toContain('p1: history(path: $p1');

    expect(out).toEqual([
      {
        path: evil,
        pulls: [
          { number: 5, title: 'T', author: 'ann', mergedAt: '2026-01-01T00:00:00Z', body: 'B' },
          { number: 6, title: 'U', author: 'ghost', mergedAt: null, body: null },
        ],
      },
      { path: 'src/b.ts', pulls: [] },
    ]);
  });

  it('makes no request for an empty path list', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await new OctokitGitHubClient('t').listMergedPullsForPaths({ owner: 'o', name: 'r' }, [], 10)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('turns a GitHub GraphQL failure into ExternalServiceError (502)', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ message: 'Bad credentials' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const err = await new OctokitGitHubClient('t')
      .listMergedPullsForPaths({ owner: 'o', name: 'r' }, ['src/a.ts'], 10)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExternalServiceError);
    expect(err).toMatchObject({ code: 'external_service_error', statusCode: 502, details: { status: 401 } });
  });
});
