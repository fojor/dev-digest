import { describe, it, expect } from 'vitest';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import { ConfigError, ExternalServiceError } from '../src/platform/errors.js';
import { makeCiAgentSource, makeCiGitHub, mapInstallFailure, mapSyncFailure } from '../src/platform/ci-adapters.js';
import { CiGitHubCallFailed } from '../src/modules/ci/domain/errors.js';
import type { GitHubClient } from '@devdigest/shared';
import type { AgentsRepository } from '../src/modules/agents/domain/ports.js';
import type { SkillsRepository } from '../src/modules/skills/domain/ports.js';

const ghError = (status: number, githubMessage: string, rateLimited = false) =>
  new ExternalServiceError('GitHub request failed', { status, githubMessage, rateLimited });

describe('mapInstallFailure', () => {
  it('AC15: 403 mentioning workflow -> workflow_permission', () => {
    expect(mapInstallFailure(ghError(403, 'refusing to allow a PAT to create or update workflow'))).toBe(
      'workflow_permission',
    );
  });
  it('AC15: other 403 -> contents_permission', () => {
    expect(mapInstallFailure(ghError(403, 'Resource not accessible by personal access token'))).toBe(
      'contents_permission',
    );
  });
  it('AC15: rate limit wins over 403', () => {
    expect(mapInstallFailure(ghError(403, 'API rate limit exceeded', true))).toBe('rate_limited');
    expect(mapInstallFailure(ghError(429, 'slow down'))).toBe('rate_limited');
  });
  it('AC15: missing token, 404 and network errors', () => {
    expect(mapInstallFailure(new ConfigError('GITHUB_TOKEN is not configured'))).toBe('no_token');
    expect(mapInstallFailure(ghError(404, 'Not Found'))).toBe('repo_unreachable');
    expect(mapInstallFailure(new Error('ECONNRESET'))).toBe('repo_unreachable');
  });
});

describe('mapSyncFailure (NFR12)', () => {
  it('403 and 401 are permission problems, not "unreachable"', () => {
    expect(mapSyncFailure(ghError(403, 'Resource not accessible by personal access token'))).toBe('permission');
    expect(mapSyncFailure(ghError(401, 'Bad credentials'))).toBe('permission');
  });
  it('404 is not_found; rate limit wins over 403', () => {
    expect(mapSyncFailure(ghError(404, 'Not Found'))).toBe('not_found');
    expect(mapSyncFailure(ghError(403, 'API rate limit exceeded', true))).toBe('rate_limited');
    expect(mapSyncFailure(ghError(429, 'slow down'))).toBe('rate_limited');
  });
  it('missing token is no_token; network errors and 5xx are unreachable', () => {
    expect(mapSyncFailure(new ConfigError('GITHUB_TOKEN is not configured'))).toBe('no_token');
    expect(mapSyncFailure(new Error('ECONNRESET'))).toBe('unreachable');
    expect(mapSyncFailure(ghError(502, 'Bad Gateway'))).toBe('unreachable');
  });
});

describe('makeCiGitHub', () => {
  const repo = { owner: 'acme', name: 'app' };

  it('AC15: a throwing client becomes a failed result, a working one a value', async () => {
    const failing = makeCiGitHub(async () => new MockGitHubClient({ failOn: { getRepoInfo: ghError(403, 'x') } }));
    expect(await failing.getRepoInfo(repo)).toEqual({ ok: false, reason: 'contents_permission' });
    const ok = makeCiGitHub(async () => new MockGitHubClient());
    const res = await ok.getRepoInfo(repo);
    expect(res.ok).toBe(true);
  });

  it('AC15: ConfigError from the client factory -> no_token', async () => {
    const gh = makeCiGitHub(async () => {
      throw new ConfigError('GITHUB_TOKEN is not configured');
    });
    expect(await gh.findOpenPr(repo, 'devdigest/ci')).toEqual({ ok: false, reason: 'no_token' });
  });
});

describe('makeCiAgentSource', () => {
  const agent = {
    id: 'a1',
    workspaceId: 'w',
    name: 'Reviewer',
    provider: 'openrouter',
    model: 'm',
    systemPrompt: 'p',
    strategy: 'auto',
    ciFailOn: 'critical',
    version: 2,
  };
  const agents = {
    getById: async (_w: string, id: string) => (id === 'a1' ? agent : undefined),
    list: async () => [agent, { ...agent, id: 'a2', name: 'Other' }],
  } as unknown as AgentsRepository;
  const skills = {
    listEnabledForAgent: async () => [{ name: 'S1', body: 'b1' }],
  } as unknown as SkillsRepository;
  const source = makeCiAgentSource(agents, skills);

  it('reads an agent with its enabled skills; unknown -> null', async () => {
    const got = await source.get('w', 'a1');
    expect(got).toMatchObject({ id: 'a1', name: 'Reviewer', version: 2, skills: [{ name: 'S1', body: 'b1' }] });
    expect(await source.get('w', 'zz')).toBeNull();
  });

  it('names returns only the requested ids', async () => {
    expect([...(await source.names('w', ['a2', 'missing']))]).toEqual([['a2', 'Other']]);
  });
});

describe('makeCiGitHub sync calls (NFR12)', () => {
  it('a failing sync call throws CiGitHubCallFailed with the reason and HTTP status', async () => {
    const client = {
      async listWorkflowRuns() {
        throw ghError(403, 'Resource not accessible by personal access token');
      },
    } as unknown as GitHubClient;
    const gh = makeCiGitHub(async () => client);
    const err = await gh
      .listWorkflowRuns({ owner: 'acme', name: 'app' }, 'devdigest-review.yml', { createdAfter: null, limit: 5 })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CiGitHubCallFailed);
    expect(err).toMatchObject({ reason: 'permission', status: 403 });
  });

  it('no token configured surfaces as no_token', async () => {
    const gh = makeCiGitHub(async () => {
      throw new ConfigError('GITHUB_TOKEN is not configured');
    });
    await expect(gh.getPullState({ owner: 'acme', name: 'app' }, 1)).rejects.toMatchObject({ reason: 'no_token' });
  });
});
