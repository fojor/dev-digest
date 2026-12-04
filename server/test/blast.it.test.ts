/**
 * GET /pulls/:id/blast — read model over the repo-intel index. The facade is a
 * fake (ContainerOverrides.repoIntel); we assert the route shape, the 404 and
 * that a closed gate never calls getBlastRadius.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrBlastRadius, PrHistory } from '@devdigest/shared';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import type { BlastResult, RepoIntel } from '../src/modules/repo-intel/types.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const BLAST: BlastResult = {
  changedSymbols: [{ file: 'src/a.ts', name: 'helper', kind: 'function' }],
  callers: [
    { file: 'src/routes.ts', symbol: 'register', viaSymbol: 'helper', line: 12, rank: 0.8 },
    { file: 'test/x.test.ts', symbol: 'it', viaSymbol: 'helper', line: 3, rank: 0.9 },
  ],
  impactedEndpoints: ['GET /x'],
  factsByFile: { 'src/routes.ts': { endpoints: ['GET /x'], crons: [] } },
  degraded: false,
  maxCallersPerSymbol: 20,
};

d('blast routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp(status: 'full' | 'degraded', github?: MockGitHubClient) {
    const calls = { blast: 0 };
    const repoIntel = {
      getIndexState: async () =>
        status === 'full'
          ? { status: 'full', lastIndexedSha: 'abc123' }
          : { status: 'degraded', lastIndexedSha: '', degradedReason: 'no_data' },
      getBlastRadius: async () => {
        calls.blast++;
        return BLAST;
      },
    } as unknown as RepoIntel;
    const app = buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { repoIntel, ...(github ? { github } : {}) },
    });
    return { app, calls };
  }

  async function seedPr() {
    const name = `blast-${Math.random().toString(36).slice(2, 8)}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 1,
        title: 'Change helper',
        author: 'a',
        branch: 'f',
        base: 'main',
        headSha: 'deadbeef',
      })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({ prId: pr!.id, path: 'src/a.ts', additions: 1, deletions: 0 });
    return pr!;
  }

  it('returns the grouped map as a valid PrBlastRadius', async () => {
    const { app, calls } = makeApp('full');
    const pr = await seedPr();
    const res = await (await app).inject({ method: 'GET', url: `/pulls/${pr.id}/blast` });
    expect(res.statusCode).toBe(200);
    const body = PrBlastRadius.parse(res.json());
    expect(body.downstream).toHaveLength(1);
    expect(body.downstream[0]!.callers.map((c) => c.file)).toEqual(['src/routes.ts']);
    expect(body.downstream[0]!.endpoints_affected).toEqual(['GET /x']);
    expect(body.stats).toEqual({ symbols: 1, callers: 1, endpoints: 1, crons: 0 });
    expect(body.degraded).toBe(false);
    expect(body.indexed_sha).toBe('abc123');
    expect(calls.blast).toBe(1);
  });

  it('404 pull_not_found for an unknown PR', async () => {
    const { app } = makeApp('full');
    const res = await (await app).inject({
      method: 'GET',
      url: '/pulls/00000000-0000-4000-8000-000000000000/blast',
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().code ?? res.json().error?.code).toBe('pull_not_found');
  });

  it('degraded index: flagged, reason set, facade not called', async () => {
    const { app, calls } = makeApp('degraded');
    const pr = await seedPr();
    const res = await (await app).inject({ method: 'GET', url: `/pulls/${pr.id}/blast` });
    expect(res.statusCode).toBe(200);
    const body = PrBlastRadius.parse(res.json());
    expect(body).toMatchObject({ degraded: true, reason: 'no_data', downstream: [] });
    expect(calls.blast).toBe(0);
  });

  it('GET /pulls/:id/history returns the merged PRs from GitHub as a valid PrHistory', async () => {
    const { app } = makeApp('full', new MockGitHubClient());
    const pr = await seedPr();
    const res = await (await app).inject({ method: 'GET', url: `/pulls/${pr.id}/history` });
    expect(res.statusCode).toBe(200);
    const body = PrHistory.parse(res.json());
    expect(body.history.map((h) => h.pr_number)).toEqual([101]);
    expect(body.history[0]!.files_overlap).toEqual(['src/a.ts']);
    expect(body.history[0]!.notes).toBe('Adds the **limiter**.');
  });
});
