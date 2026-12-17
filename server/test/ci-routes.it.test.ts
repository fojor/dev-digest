import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ExternalServiceError } from '../src/platform/errors.js';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { unzipSync } from 'fflate';
import type { WorkflowRunMeta } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient, MockSecretsProvider, type MockGitHubOptions } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { DrizzleAgentsRepository } from '../src/modules/agents/infrastructure/agents.repository.js';
import { DrizzleSkillsRepository } from '../src/modules/skills/infrastructure/skills.repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const SHA = 'a'.repeat(40);
const REPO = 'acme/cirepo';

d('ci routes (Testcontainers pg, mock GitHub)', () => {
  let pg: PgFixture;
  let ws: string;
  let agentId: string;
  let agentName: string;
  let repoId: string;
  let pullId: string;
  let skillId: string;
  let runnerDir: string;
  let ghOpts: MockGitHubOptions;
  let github: MockGitHubClient;
  let app: Awaited<ReturnType<typeof buildApp>>;

  const config = () =>
    loadConfig({ ...process.env, NODE_ENV: 'test', CI_RUNNER_DIR: runnerDir } as NodeJS.ProcessEnv);

  const body = {
    triggers: ['opened', 'synchronize'],
    post_as: 'github_review',
    confirm_replace: false,
  };

  const artifact = (over: Record<string, unknown> = {}) =>
    JSON.stringify({
      schema_version: 1,
      repository: REPO,
      pr_number: 7,
      commit_sha: SHA,
      agent: agentName,
      agent_version: 1,
      model: 'm',
      runner_version: '1.0.0',
      verdict: 'COMMENT',
      blockers: 0,
      findings_count: 2,
      critical: 0,
      warning: 2,
      suggestion: 0,
      cost_usd: 0.02,
      duration_ms: 1500,
      ...over,
    });

  const run = (id: number, offsetSec: number, conclusion: string, headSha = SHA): WorkflowRunMeta => {
    const at = new Date(Date.now() + offsetSec * 1000).toISOString();
    return {
      id,
      attempt: 1,
      status: 'completed',
      conclusion,
      headSha,
      repoFullName: REPO,
      prNumbers: [7],
      htmlUrl: `https://github.com/${REPO}/actions/runs/${id}`,
      createdAt: at,
      runStartedAt: at,
      updatedAt: at,
    };
  };

  beforeAll(async () => {
    runnerDir = await mkdtemp(join(tmpdir(), 'ci-runner-'));
    await mkdir(join(runnerDir, 'dist'));
    await writeFile(join(runnerDir, 'dist', 'index.js'), 'console.log("runner");\n');
    await writeFile(join(runnerDir, 'package.json'), JSON.stringify({ version: '1.0.0' }));

    pg = await startPg();
    await seed(pg.handle.db);
    const [w] = await pg.handle.db.select().from(t.workspaces);
    ws = w!.id;
    const [agent] = await pg.handle.db.select().from(t.agents).where(eq(t.agents.workspaceId, ws));
    agentId = agent!.id;
    agentName = agent!.name;
    await pg.handle.db
      .update(t.agents)
      .set({ provider: 'openrouter', model: 'anthropic/claude-sonnet-4' })
      .where(eq(t.agents.id, agentId));

    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'acme', name: 'cirepo', fullName: REPO })
      .returning();
    repoId = repo!.id;
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws,
        repoId,
        number: 7,
        title: 'PR',
        author: 'a',
        branch: 'feat',
        base: 'main',
        headSha: SHA,
        body: '',
      })
      .returning();
    pullId = pr!.id;

    const skill = await new DrizzleSkillsRepository(pg.handle.db).create(
      { workspaceId: ws, name: 'ci-skill', description: 'd', type: 'custom', source: 'manual', body: 'body' },
      1,
    );
    skillId = skill.id;
    await new DrizzleAgentsRepository(pg.handle.db).linkSkill(agentId, skillId, 0);

    ghOpts = { runs: [], artifacts: {}, jobUrls: {} };
    github = new MockGitHubClient(ghOpts);
    app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider({}),
        github,
        git: new MockGitClient({}),
      },
    });
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
    if (runnerDir) await rm(runnerDir, { recursive: true, force: true });
  });

  const post = (url: string, payload?: unknown) =>
    app.inject({ method: 'POST', url, ...(payload === undefined ? {} : { payload: payload as object }) });

  it('AC4: preview lists the five file kinds and never sends the runner contents', async () => {
    const res = await post(`/agents/${agentId}/ci/preview`, { repo_id: repoId, triggers: body.triggers, post_as: body.post_as });
    expect(res.statusCode).toBe(200);
    const files = res.json().files as { kind: string; contents: string | null; runner_version: string | null }[];
    expect(new Set(files.map((f) => f.kind))).toEqual(new Set(['manifest', 'skill', 'memory', 'runner', 'workflow']));
    const runner = files.find((f) => f.kind === 'runner')!;
    expect(runner.contents).toBeNull();
    expect(runner.runner_version).toBe('1.0.0');
  });

  it('AC7: the workflow check names the forbidden trigger and its line', async () => {
    const res = await post('/ci/workflow/check', {
      workflow: 'name: x\non:\n  pull_request_target:\n    types: [opened]\npermissions:\n  contents: read\njobs: {}\n',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().errors).toContainEqual({ line: 3, rule: 'forbidden_trigger' });
  });

  it('AC17/AC33/AC37 + AC13: install opens the PR and the CI tab lists it as pr_open with choices', async () => {
    const res = await post(`/agents/${agentId}/ci/install`, { repo_id: repoId, ...body });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ pr_url: 'https://github.com/mock/mock/pull/1', updated_existing_pr: false });
    expect(github.openedPrs[0]?.title).toBe('Add DevDigest CI review');

    const view = await app.inject({ method: 'GET', url: `/agents/${agentId}/ci` });
    expect(view.statusCode).toBe(200);
    const json = view.json();
    expect(json.installations).toHaveLength(1);
    expect(json.installations[0]).toMatchObject({
      repo: REPO,
      state: 'pr_open',
      exported_version: 1,
      choices: { triggers: body.triggers, post_as: 'github_review', install_method: 'pr' },
    });
  });

  it('AC14: a second install reuses the open PR', async () => {
    github.findOpenPr = async () => ({ url: 'https://github.com/mock/mock/pull/1', number: 1 });
    const res = await post(`/agents/${agentId}/ci/install`, { repo_id: repoId, ...body });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ pr_number: 1, updated_existing_pr: true });
    expect(github.openedPrs).toHaveLength(1);
  });

  it('AC16: the zip holds the same paths as the preview', async () => {
    const preview = await post(`/agents/${agentId}/ci/preview`, { repo_id: repoId, triggers: body.triggers, post_as: body.post_as });
    const res = await post(`/agents/${agentId}/ci/zip`, { repo_id: repoId, ...body });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/zip');
    expect(res.headers['content-disposition']).toContain('devdigest-ci-cirepo.zip');
    const entries = Object.keys(unzipSync(new Uint8Array(res.rawPayload))).sort();
    const paths = (preview.json().files as { path: string }[]).map((f) => f.path).sort();
    expect(entries).toEqual(paths);
    // The zip records a manual installation on the same agent + repo (one row per agent and repo).
    const view = await app.inject({ method: 'GET', url: `/agents/${agentId}/ci` });
    expect(view.json().installations[0].state).toBe('manual');
  });

  it('AC15/E3: with no GitHub token the install answers 502 ci_install_failed no_token', async () => {
    const noToken = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { secrets: new MockSecretsProvider({}), git: new MockGitClient({}) },
    });
    try {
      const res = await noToken.inject({
        method: 'POST',
        url: `/agents/${agentId}/ci/install`,
        payload: { repo_id: repoId, ...body },
      });
      expect(res.statusCode).toBe(502);
      expect(res.json().error).toMatchObject({ code: 'ci_install_failed', details: { reason: 'no_token' } });
    } finally {
      await noToken.close();
    }
  });

  it('AC28-AC30/AC39 + AC31: sync records accepted and failed runs; GET /ci/runs lists them newest first', async () => {
    ghOpts.runs = [
      run(101, 10, 'success'),
      run(102, 20, 'failure'),
      run(103, 30, 'success', 'b'.repeat(40)),
    ];
    ghOpts.artifacts = {
      101: { kind: 'ok', text: artifact() },
      103: { kind: 'ok', text: artifact() },
    };
    ghOpts.jobUrls = { 101: 'https://github.com/acme/cirepo/actions/runs/101/job/1', 102: 'https://github.com/acme/cirepo/actions/runs/102/job/1' };

    const sync = await post('/ci/sync');
    expect(sync.statusCode).toBe(200);
    expect(sync.json()).toMatchObject({ unreachable: false, recorded: 2, rejected: 1 });

    const list = await app.inject({ method: 'GET', url: '/ci/runs' });
    const page = list.json();
    expect(page.sync.unreachable).toBe(false);
    expect(page.items.map((i: { status: string }) => i.status)).toEqual(['failed', 'completed']);
    expect(page.items[0]).toMatchObject({ verdict: null, findings: null, job_url: 'https://github.com/acme/cirepo/actions/runs/102/job/1' });
    expect(page.items[1]).toMatchObject({
      verdict: 'COMMENT',
      findings: { total: 2, warning: 2 },
      agent_name: agentName,
      job_url: 'https://github.com/acme/cirepo/actions/runs/101/job/1',
    });

    const view = await app.inject({ method: 'GET', url: `/agents/${agentId}/ci` });
    expect(view.json().installations[0].last_rejection).toMatchObject({ reason: 'commit_mismatch' });
    expect(view.json().recent_runs).toHaveLength(2);
  });

  it('AC30: syncing again records nothing new', async () => {
    const sync = await post('/ci/sync', { agent_id: agentId });
    expect(sync.json()).toMatchObject({ recorded: 0 });
    const rows = await pg.handle.db.select().from(t.ciRuns);
    expect(rows).toHaveLength(2);
  });

  it('AC31/NFR6: limit and cursor page through the runs without overlap', async () => {
    const first = (await app.inject({ method: 'GET', url: '/ci/runs?limit=1' })).json();
    expect(first.items).toHaveLength(1);
    expect(first.next_cursor).toBeTruthy();
    const second = (await app.inject({ method: 'GET', url: `/ci/runs?limit=1&cursor=${first.next_cursor}` })).json();
    expect(second.items).toHaveLength(1);
    expect(second.items[0].id).not.toBe(first.items[0].id);
    expect(second.next_cursor).toBeNull();
  });

  it('AC47: a CI run is absent from the PR run history (pr_id stays NULL)', async () => {
    const res = await app.inject({ method: 'GET', url: `/pulls/${pullId}/runs` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
    const ciAgentRuns = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.source, 'ci'));
    expect(ciAgentRuns.length).toBeGreaterThan(0);
    expect(ciAgentRuns.every((r) => r.prId === null)).toBe(true);
  });

  it('P1: a CI run does not change the skill pull statistics', async () => {
    const before = (await app.inject({ method: 'GET', url: `/skills/${skillId}/stats` })).json();
    const recorded = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.source, 'ci'));
    expect(recorded.length).toBeGreaterThan(0);
    await pg.handle.db.insert(t.agentRuns).values({
      workspaceId: ws,
      agentId,
      source: 'ci',
      status: 'done',
      ranAt: new Date(),
    });
    const after = (await app.inject({ method: 'GET', url: `/skills/${skillId}/stats` })).json();
    expect(after).toEqual(before);
  });

  it('NFR12: when GitHub cannot be reached the runs stay and the page says so', async () => {
    Object.defineProperty(ghOpts, 'runs', {
      get() {
        throw new Error('network down');
      },
      configurable: true,
    });
    const sync = await post('/ci/sync');
    expect(sync.statusCode).toBe(200);
    expect(sync.json()).toMatchObject({ unreachable: true, failure: 'unreachable' });
    const page = (await app.inject({ method: 'GET', url: '/ci/runs' })).json();
    expect(page.sync).toMatchObject({ unreachable: true, failure: 'unreachable' });
    expect(page.sync.up_to).toBeTruthy();
    expect(page.items).toHaveLength(2);
  });

  // Regression: a token without Actions: Read got 403 and the page said "Could not reach GitHub".
  it('NFR12: a 403 from GitHub is reported as a permission problem', async () => {
    Object.defineProperty(ghOpts, 'runs', {
      get() {
        throw new ExternalServiceError('GitHub request failed', { status: 403, githubMessage: 'Resource not accessible' });
      },
      configurable: true,
    });
    const sync = await post('/ci/sync');
    expect(sync.json()).toMatchObject({ unreachable: true, failure: 'permission' });
    const page = (await app.inject({ method: 'GET', url: '/ci/runs' })).json();
    expect(page.sync.failure).toBe('permission');
    expect(page.items).toHaveLength(2);
  });
});
