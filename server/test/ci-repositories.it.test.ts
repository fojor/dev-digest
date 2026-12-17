import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { DrizzleCiInstallationsRepository } from '../src/modules/ci/infrastructure/ci-installations.repository.js';
import { DrizzleCiRunsRepository } from '../src/modules/ci/infrastructure/ci-runs.repository.js';
import type { NewRecordedRun } from '../src/modules/ci/domain/types.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('ci repositories (Testcontainers pg)', () => {
  let pg: PgFixture;
  let ws: string;
  let agentId: string;
  let installs: DrizzleCiInstallationsRepository;
  let runs: DrizzleCiRunsRepository;
  let installationId: string;

  const run = (n: number, over: Partial<NewRecordedRun> = {}): NewRecordedRun => ({
    workspaceId: ws,
    installationId,
    agentId,
    repo: 'acme/app',
    prNumber: 7,
    commitSha: 'a'.repeat(40),
    workflowRunId: n,
    runAttempt: 1,
    jobUrl: `https://github.com/acme/app/actions/runs/${n}/job/1`,
    status: 'completed',
    verdict: 'COMMENT',
    findingsCount: 2,
    blockers: 0,
    critical: 0,
    warning: 2,
    suggestion: 0,
    costUsd: 0.01,
    durationMs: 1000,
    agentVersion: 1,
    runnerVersion: '1.0.0',
    model: 'openai/gpt-4.1',
    ranAt: new Date(Date.UTC(2026, 0, 1, 0, 0, n)),
    ...over,
  });

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [w] = await pg.handle.db.select().from(t.workspaces);
    ws = w!.id;
    const [a] = await pg.handle.db.select().from(t.agents).where(eq(t.agents.workspaceId, ws));
    agentId = a!.id;
    installs = new DrizzleCiInstallationsRepository(pg.handle.db);
    runs = new DrizzleCiRunsRepository(pg.handle.db);
    const inst = await installs.upsert({
      workspaceId: ws,
      agentId,
      repoId: null,
      repo: 'acme/app',
      state: 'pr_open',
      exportedVersion: 1,
      exportedFailOn: 'critical',
      exportedAgentName: 'Reviewer',
      choices: { triggers: ['opened', 'synchronize'], post_as: 'github_review', install_method: 'pr', workflow_override: null },
      prNumber: 3,
      prUrl: 'https://github.com/acme/app/pull/3',
      ingestAfter: new Date('2026-01-01T00:00:00Z'),
    });
    installationId = inst.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('installations: upsert is unique per agent + repo and keeps ingest_after', async () => {
    const again = await installs.upsert({
      workspaceId: ws,
      agentId,
      repoId: null,
      repo: 'acme/app',
      state: 'manual',
      exportedVersion: 2,
      exportedFailOn: 'warning',
      exportedAgentName: 'Reviewer',
      choices: { triggers: ['opened'], post_as: 'none', install_method: 'zip', workflow_override: null },
      prNumber: null,
      prUrl: null,
      ingestAfter: new Date('2030-01-01T00:00:00Z'),
    });
    expect(again.id).toBe(installationId);
    expect(again.state).toBe('manual');
    expect(again.choices.post_as).toBe('none');
    expect(again.ingestAfter?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(await installs.listForAgent(ws, agentId)).toHaveLength(1);
    expect(await installs.listByRepo(ws, 'ACME/App')).toHaveLength(1);
    expect(await installs.listSyncable(ws, agentId)).toHaveLength(1);
    await installs.update(installationId, { state: 'replaced' });
    expect(await installs.listSyncable(ws)).toHaveLength(0);
    await installs.update(installationId, { state: 'active' });
  });

  it('AC30/E14: recordRun twice leaves one agent_runs row and one ci_runs row', async () => {
    expect(await runs.recordRun(run(1))).toBe(true);
    expect(await runs.recordRun(run(1))).toBe(false);
    const ciRows = await pg.handle.db.select().from(t.ciRuns).where(eq(t.ciRuns.workflowRunId, 1));
    expect(ciRows).toHaveLength(1);
    const agentRows = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.source, 'ci'));
    expect(agentRows).toHaveLength(1);
    expect(agentRows[0]).toMatchObject({ source: 'ci', prId: null, status: 'done', provider: 'openrouter' });
    expect(await runs.knownRunKeys('acme/app', [1, 2])).toEqual(new Set(['1:1']));
  });

  it('AC39: a failed run is recorded with its status and no verdict', async () => {
    await runs.recordRun(
      run(2, { status: 'failed', verdict: null, findingsCount: null, critical: null, warning: null, suggestion: null, costUsd: null }),
    );
    const [row] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.status, 'failed'));
    expect(row).toBeDefined();
    const last = await runs.lastForInstallations([installationId]);
    expect(last.get(installationId)).toMatchObject({ workflowRunId: 2, status: 'failed', verdict: null });
  });

  it('AC38/NFR6: 10,000 rows page by 50 in under 2 s, no overlap; recent-for-agent returns 20', async () => {
    const agentRows = Array.from({ length: 10_000 }, (_, i) => ({
      workspaceId: ws,
      agentId,
      ranAt: new Date(Date.UTC(2026, 1, 1) + i * 1000),
      source: 'ci' as const,
      status: 'done',
    }));
    const inserted: { id: string }[] = [];
    for (let i = 0; i < agentRows.length; i += 2000) {
      inserted.push(
        ...(await pg.handle.db.insert(t.agentRuns).values(agentRows.slice(i, i + 2000)).returning({ id: t.agentRuns.id })),
      );
    }
    for (let i = 0; i < inserted.length; i += 2000) {
      await pg.handle.db.insert(t.ciRuns).values(
        inserted.slice(i, i + 2000).map((r, j) => ({
          workspaceId: ws,
          ciInstallationId: installationId,
          agentRunId: r.id,
          repo: 'acme/app',
          prNumber: 7,
          ranAt: new Date(Date.UTC(2026, 1, 1) + (i + j) * 1000),
          status: 'completed',
          workflowRunId: 1000 + i + j,
          runAttempt: 1,
        })),
      );
    }
    const started = Date.now();
    const first = await runs.listPage(ws, null, 50);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(first.items).toHaveLength(50);
    expect(first.nextCursor).not.toBeNull();
    const second = await runs.listPage(ws, first.nextCursor, 50);
    expect(second.items).toHaveLength(50);
    const ids = new Set([...first.items, ...second.items].map((r) => r.id));
    expect(ids.size).toBe(100);
    expect(first.items[0]!.ranAt.getTime()).toBeGreaterThan(first.items[49]!.ranAt.getTime());
    expect(first.items[49]!.ranAt.getTime()).toBeGreaterThan(second.items[0]!.ranAt.getTime());

    const recent = await runs.listRecentForAgent(ws, agentId, 20);
    expect(recent).toHaveLength(20);
    expect(recent[0]!.id).toBe(first.items[0]!.id);
  }, 60_000);

  it('a malformed cursor serves the first page', async () => {
    const page = await runs.listPage(ws, 'not-a-cursor', 5);
    expect(page.items).toHaveLength(5);
  });
});
