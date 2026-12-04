import { describe, expect, it } from 'vitest';
import { createApiClient } from '../src/api/client.js';
import { createResolver, normalizeRepoInput } from '../src/api/resolve.js';
import { ApiHttpError, ToolFailure } from '../src/errors.js';
import { createFakeApi } from './helpers/fake-api.js';
import { pull, repo } from './helpers/fixtures.js';

function setup(routes = {}) {
  const api = createFakeApi({
    'GET /repos': { json: [repo(), repo({ id: 'repo-2', full_name: 'Acme/Other', name: 'Other' })] },
    'GET /repos/:id/pulls': { json: [pull(3), pull(4), pull(5, null)] },
    ...routes,
  });
  let t = 0;
  const client = createApiClient({ baseUrl: new URL('http://127.0.0.1:3001'), fetch: api.fetch });
  const resolver = createResolver({ api: client, now: () => t });
  return { api, resolver, advance: (ms: number) => (t += ms) };
}

describe('normalizeRepoInput', () => {
  it('strips URL prefix, .git suffix and trailing slash', () => {
    expect(normalizeRepoInput(' https://github.com/acme/api.git ')).toBe('acme/api');
    expect(normalizeRepoInput('https://github.com/acme/api/')).toBe('acme/api');
    expect(normalizeRepoInput('acme/api')).toBe('acme/api');
  });
});

describe('resolveRepo', () => {
  it('matches full_name case-insensitively', async () => {
    const { resolver } = setup();
    expect(await resolver.resolveRepo('ACME/API')).toEqual({ id: 'repo-1', fullName: 'acme/api' });
    expect((await resolver.resolveRepo('acme/other')).id).toBe('repo-2');
  });

  it('rejects a malformed repo without calling the API', async () => {
    const { resolver, api } = setup();
    await expect(resolver.resolveRepo('just-a-name')).rejects.toMatchObject({ condition: { kind: 'malformed_repo' } });
    expect(api.calls).toHaveLength(0);
  });

  it('lists known repos for an unknown one', async () => {
    const { resolver } = setup();
    const err = await resolver.resolveRepo('x/y').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ToolFailure);
    expect((err as ToolFailure).condition).toMatchObject({ kind: 'repo_not_found', known: ['acme/api', 'Acme/Other'] });
  });

  it('caches the repo list for 60 s, refetching on a miss and after the TTL', async () => {
    const { resolver, api, advance } = setup();
    await resolver.resolveRepo('acme/api');
    await resolver.resolveRepo('acme/api');
    expect(api.callsTo('GET /repos')).toHaveLength(1);
    advance(61_000);
    await resolver.resolveRepo('acme/api');
    expect(api.callsTo('GET /repos')).toHaveLength(2);
    // miss inside the TTL -> one refresh (repo added in the UI meanwhile)
    await resolver.resolveRepo('nope/nope').catch(() => undefined);
    expect(api.callsTo('GET /repos')).toHaveLength(3);
  });
});

describe('resolvePull / withPull', () => {
  const repoRef = { id: 'repo-1', fullName: 'acme/api' };

  it('resolves by number, caches, and ignores PRs without an id', async () => {
    const { resolver, api } = setup();
    expect(await resolver.resolvePull(repoRef, 3)).toBe('pr-3');
    expect(await resolver.resolvePull(repoRef, 3)).toBe('pr-3');
    expect(api.callsTo('GET /repos/:id/pulls')).toHaveLength(1);
    const err = await resolver.resolvePull(repoRef, 5).catch((e: unknown) => e);
    expect((err as ToolFailure).condition).toEqual({ kind: 'pr_not_found', repo: 'acme/api', prNumber: 5, known: [3, 4] });
  });

  it('evicts the cache on pull_not_found and retries once', async () => {
    let n = 0;
    const { resolver, api } = setup({
      'GET /repos/:id/pulls': () => ({ json: [pull(3, n++ === 0 ? 'stale' : 'fresh')] }),
    });
    const seen: string[] = [];
    const out = await resolver.withPull(repoRef, 3, (prId) => {
      seen.push(prId);
      if (prId === 'stale') {
        return Promise.reject(new ApiHttpError(404, 'pull_not_found', 'gone'));
      }
      return Promise.resolve('ok');
    });
    expect(out).toBe('ok');
    expect(seen).toEqual(['stale', 'fresh']);
    expect(api.callsTo('GET /repos/:id/pulls')).toHaveLength(2);
  });

  it('does not retry other errors', async () => {
    const { resolver } = setup();
    await expect(
      resolver.withPull(repoRef, 3, () => Promise.reject(new ApiHttpError(500, 'internal_error', 'x'))),
    ).rejects.toMatchObject({ status: 500 });
  });
});
