import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import * as t from '../src/db/schema.js';
import { DrizzleOnboardingRepository } from '../src/modules/onboarding/infrastructure/onboarding.repository.js';
import type { Tour } from '../src/modules/onboarding/domain/types.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const tourOf = (sha: string): Tour => ({
  commitSha: sha,
  filesIndexed: 7,
  indexPartial: true,
  generatedAt: new Date(),
  architecture: { status: 'ok', paragraphs: ['p'], diagram: null },
  criticalPaths: { status: 'failed' },
  runLocally: { status: 'ok', items: [{ command: 'npm test', source: 'README.md' }] },
  readingPath: { status: 'ok', items: [{ path: 'src/a.ts', kind: 'file', reason: 'r' }] },
});

/** Onboarding tour + generation claim (Testcontainers pg). */
d('DrizzleOnboardingRepository (Testcontainers pg)', () => {
  let pg: PgFixture;
  let repo: DrizzleOnboardingRepository;

  beforeAll(async () => {
    pg = await startPg();
    repo = new DrizzleOnboardingRepository(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function seedRepo() {
    const db = pg.handle.db;
    const [ws] = await db.insert(t.workspaces).values({ name: 'ws' }).returning();
    const name = `r-${Math.random().toString(36).slice(2, 8)}`;
    const [r] = await db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'o', name, fullName: `o/${name}`, clonePath: '/tmp/x' })
      .returning();
    return { ws: ws!, repo: r! };
  }

  it('AC4/E9: two concurrent claims — exactly one wins', async () => {
    const { repo: r } = await seedRepo();
    const results = await Promise.all([
      repo.claimGeneration(r.id, 'manual', new Date()),
      repo.claimGeneration(r.id, 'auto', new Date()),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await repo.claimGeneration(r.id, 'manual', new Date())).toBe(false);
  });

  it('AC3: complete stores the tour and succeeded; a stale startedAt cannot complete', async () => {
    const { ws, repo: r } = await seedRepo();
    const startedAt = new Date();
    expect(await repo.claimGeneration(r.id, 'manual', startedAt)).toBe(true);
    expect(await repo.completeGeneration(r.id, startedAt, tourOf('a'.repeat(40)))).toBe(true);
    expect((await repo.getGeneration(r.id))?.status).toBe('succeeded');
    const saved = await repo.getTour(r.id);
    expect(saved).toMatchObject({ commitSha: 'a'.repeat(40), filesIndexed: 7, indexPartial: true });
    expect(saved?.criticalPaths).toEqual({ status: 'failed' });
    expect(await repo.findRepo(ws.id, r.id)).toMatchObject({ id: r.id, cloned: true });
    expect(await repo.findRepo('00000000-0000-0000-0000-000000000000', r.id)).toBeNull();

    const next = new Date(startedAt.getTime() + 1000);
    expect(await repo.claimGeneration(r.id, 'manual', next)).toBe(true);
    expect(await repo.completeGeneration(r.id, startedAt, tourOf('c'.repeat(40)))).toBe(false);
    expect((await repo.getTour(r.id))?.commitSha).toBe('a'.repeat(40));
  });

  it('AC21: fail leaves the tour unchanged and records the reason', async () => {
    const { repo: r } = await seedRepo();
    const first = new Date();
    await repo.claimGeneration(r.id, 'manual', first);
    await repo.completeGeneration(r.id, first, tourOf('a'.repeat(40)));
    const second = new Date(first.getTime() + 1000);
    await repo.claimGeneration(r.id, 'manual', second);
    expect(await repo.failGeneration(r.id, second, 'timeout')).toBe(true);
    expect(await repo.getGeneration(r.id)).toMatchObject({ status: 'failed', failureReason: 'timeout' });
    expect((await repo.getTour(r.id))?.commitSha).toBe('a'.repeat(40));
    expect(await repo.failGeneration(r.id, second, 'timeout')).toBe(false);
  });

  it('E13: failAllRunning marks every running row interrupted', async () => {
    const a = await seedRepo();
    const b = await seedRepo();
    await repo.claimGeneration(a.repo.id, 'auto', new Date());
    await repo.claimGeneration(b.repo.id, 'manual', new Date());
    expect(await repo.failAllRunning('interrupted')).toBeGreaterThanOrEqual(2);
    expect(await repo.getGeneration(a.repo.id)).toMatchObject({ status: 'failed', failureReason: 'interrupted' });
  });

  it('AC22: isRepoBusy sees a fresh running index job, not an old one or another repo', async () => {
    const { ws, repo: r } = await seedRepo();
    const other = await seedRepo();
    const db = pg.handle.db;
    const now = Date.now();
    const since = new Date(now - 15 * 60_000);
    expect(await repo.isRepoBusy(r.id, since)).toBe(false);
    const [job] = await db
      .insert(t.jobs)
      .values({
        workspaceId: ws.id,
        kind: 'repo-intel-index',
        payload: { repoId: r.id },
        status: 'running',
        scheduledAt: new Date(now - 60_000),
      })
      .returning({ id: t.jobs.id });
    expect(await repo.isRepoBusy(r.id, since)).toBe(true);
    expect(await repo.isRepoBusy(r.id, since, job!.id)).toBe(false);
    expect(await repo.isRepoBusy(r.id, since, '00000000-0000-0000-0000-000000000000')).toBe(true);
    expect(await repo.isRepoBusy(other.repo.id, since)).toBe(false);
    await db.update(t.jobs).set({ scheduledAt: new Date(now - 60 * 60_000) }).where(eq(t.jobs.workspaceId, ws.id));
    expect(await repo.isRepoBusy(r.id, since)).toBe(false);
  });

  it('E21: deleting the repo cascades both rows', async () => {
    const { repo: r } = await seedRepo();
    const startedAt = new Date();
    await repo.claimGeneration(r.id, 'manual', startedAt);
    await repo.completeGeneration(r.id, startedAt, tourOf('a'.repeat(40)));
    await pg.handle.db.delete(t.repos).where(eq(t.repos.id, r.id));
    expect(await repo.getTour(r.id)).toBeNull();
    expect(await repo.getGeneration(r.id)).toBeNull();
  });
});
