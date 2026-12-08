import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockLLMProvider, MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';
import type { LLMProvider } from '@devdigest/shared';
import { OnboardingView } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const SHA = 'a'.repeat(40);
const DRAFT = {
  architecture: { paragraphs: ['Entry is `src/index.ts`.'] },
  critical_paths: ['src/index.ts', 'src/a.ts', 'src/b.ts'].map((path) => ({ path, reason: 'core' })),
  run_locally: [{ command: 'npm run dev', source: 'README.md' }],
  reading_path: ['src/index.ts', 'src/a.ts', 'src/b.ts'].map((path) => ({ path, reason: 'read' })),
};
const GIT = {
  treeFiles: ['README.md', 'src/index.ts', 'src/a.ts', 'src/b.ts'],
  showFiles: { 'README.md': 'Run: npm run dev', 'src/index.ts': 'x', 'src/a.ts': 'x', 'src/b.ts': 'x' },
};
const MISSING = '00000000-0000-4000-8000-000000000000';

/** Onboarding Tour routes wired through the container (Testcontainers pg). */
d('onboarding routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let sha = SHA;
  let filesIndexed = 4;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const repoIntel = (): RepoIntel =>
    ({
      getIndexState: async () => ({ status: 'full', lastIndexedSha: sha, filesIndexed }),
      getTopFilesByRank: async () => [],
      getCriticalPaths: async () => [],
      getRepoMap: async () => ({ text: '', tokens: 0, cached: false, degraded: true }),
    }) as unknown as RepoIntel;

  function makeApp(o: { llm?: LLMProvider | null } = {}) {
    const llm = o.llm === undefined ? new MockLLMProvider('openai', { structuredBySchema: { OnboardingTourDraft: DRAFT } }) : o.llm;
    return buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider({}),
        ...(llm ? { llm: { openrouter: llm } } : {}),
        repoIntel: repoIntel(),
        git: new MockGitClient(GIT),
      },
    });
  }

  async function newRepo(o: { clonePath?: string | null } = {}) {
    const name = `r${Math.random().toString(36).slice(2, 8)}`;
    const [r] = await pg.handle.db
      .insert(t.repos)
      .values({
        workspaceId,
        owner: 'o',
        name,
        fullName: `o/${name}`,
        clonePath: o.clonePath === undefined ? '/tmp/clone' : o.clonePath,
      })
      .returning();
    return r!.id;
  }

  async function settle(app: Awaited<ReturnType<typeof makeApp>>, repoId: string) {
    for (let i = 0; i < 100; i++) {
      const body = OnboardingView.parse((await app.inject({ method: 'GET', url: `/repos/${repoId}/onboarding` })).json());
      if (body.generation.status !== 'running') return body;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('generation did not settle');
  }

  it('AC2: GET on a fresh repo is ready, idle, with no tour', async () => {
    const app = await makeApp();
    const repoId = await newRepo();
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/onboarding` });
    expect(res.statusCode).toBe(200);
    expect(OnboardingView.parse(res.json())).toMatchObject({
      readiness: 'ready',
      tour: null,
      stale: false,
      generation: { status: 'idle', trigger: null, failure: null },
      latest_indexed_sha: SHA,
    });
  });

  it('AC3/AC28: POST → 202 running; polling GET shows the saved tour', async () => {
    const app = await makeApp();
    const repoId = await newRepo();
    const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/onboarding/generate` });
    expect(res.statusCode).toBe(202);
    expect(OnboardingView.parse(res.json()).generation).toMatchObject({ status: 'running', trigger: 'manual' });
    const body = await settle(app, repoId);
    expect(body.generation.status).toBe('idle');
    expect(body.tour).toMatchObject({ commit_sha: SHA, files_indexed: 4, index_partial: false });
    expect(body.tour?.architecture.status).toBe('ok');
    expect(body.tour?.run_locally).toEqual({ status: 'ok', items: [{ command: 'npm run dev', source: 'README.md' }] });
    expect(body.tour?.critical_paths.status === 'ok' && body.tour.critical_paths.items).toHaveLength(3);
  });

  it('E9: a second POST while running → 409 onboarding_in_progress', async () => {
    const repoId = await newRepo();
    const app = await makeApp();
    await pg.handle.db.insert(t.onboardingGenerations).values({
      repoId,
      status: 'running',
      trigger: 'auto',
      startedAt: new Date(),
    });
    const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/onboarding/generate` });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('onboarding_in_progress');
    const view = OnboardingView.parse((await app.inject({ method: 'GET', url: `/repos/${repoId}/onboarding` })).json());
    expect(view.generation.status).toBe('running');
  });

  it('AC22: repo without a clone → not_ready and POST 409', async () => {
    const app = await makeApp();
    const repoId = await newRepo({ clonePath: null });
    const view = OnboardingView.parse((await app.inject({ method: 'GET', url: `/repos/${repoId}/onboarding` })).json());
    expect(view.readiness).toBe('not_ready');
    const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/onboarding/generate` });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('onboarding_repo_not_ready');
  });

  it('AC23: no indexed source files → nothing_to_tour and POST 409', async () => {
    const app = await makeApp();
    const repoId = await newRepo();
    filesIndexed = 0;
    try {
      const view = OnboardingView.parse((await app.inject({ method: 'GET', url: `/repos/${repoId}/onboarding` })).json());
      expect(view.readiness).toBe('nothing_to_tour');
      const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/onboarding/generate` });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('onboarding_nothing_to_tour');
    } finally {
      filesIndexed = 4;
    }
  });

  it('AC27: no key → no_api_key with the provider, POST 409 with details', async () => {
    const app = await makeApp({ llm: null });
    const repoId = await newRepo();
    const view = OnboardingView.parse((await app.inject({ method: 'GET', url: `/repos/${repoId}/onboarding` })).json());
    expect(view).toMatchObject({ readiness: 'no_api_key', provider: 'openrouter' });
    const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/onboarding/generate` });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatchObject({ code: 'onboarding_no_api_key', details: { provider: 'openrouter' } });
  });

  it('AC24: a changed index sha marks the tour stale', async () => {
    const app = await makeApp();
    const repoId = await newRepo();
    await app.inject({ method: 'POST', url: `/repos/${repoId}/onboarding/generate` });
    expect((await settle(app, repoId)).stale).toBe(false);
    sha = 'c'.repeat(40);
    try {
      const view = OnboardingView.parse((await app.inject({ method: 'GET', url: `/repos/${repoId}/onboarding` })).json());
      expect(view.stale).toBe(true);
      expect(view.tour?.commit_sha).toBe(SHA);
    } finally {
      sha = SHA;
    }
  });

  it('AC21: a failing model keeps the earlier tour and reports the failure', async () => {
    const good = await makeApp();
    const repoId = await newRepo();
    await good.inject({ method: 'POST', url: `/repos/${repoId}/onboarding/generate` });
    await settle(good, repoId);
    const failing = {
      id: 'openrouter',
      completeStructured: async () => {
        throw new Error('503 upstream');
      },
    } as unknown as LLMProvider;
    const bad = await makeApp({ llm: failing });
    const res = await bad.inject({ method: 'POST', url: `/repos/${repoId}/onboarding/generate` });
    expect(res.statusCode).toBe(202);
    const body = await settle(bad, repoId);
    expect(body.generation).toMatchObject({ status: 'failed', failure: 'model_unavailable' });
    expect(body.tour?.commit_sha).toBe(SHA);
    const [row] = await pg.handle.db.select().from(t.onboarding).where(eq(t.onboarding.repoId, repoId));
    expect(row?.commitSha).toBe(SHA);
  });

  it('404 for an unknown repo id, 422 for a non-uuid', async () => {
    const app = await makeApp();
    const missing = await app.inject({ method: 'GET', url: `/repos/${MISSING}/onboarding` });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('repo_not_found');
    const post = await app.inject({ method: 'POST', url: `/repos/${MISSING}/onboarding/generate` });
    expect(post.statusCode).toBe(404);
    const bad = await app.inject({ method: 'GET', url: `/repos/not-a-uuid/onboarding` });
    expect(bad.statusCode).toBe(422);
  });
});
