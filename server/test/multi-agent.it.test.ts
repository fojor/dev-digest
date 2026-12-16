import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { eq } from 'drizzle-orm';
import type { Review } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

const REVIEW_FIXTURE: Review = {
  verdict: 'request_changes',
  summary: 'Hardcoded Stripe secret introduced.',
  score: 42,
  findings: [
    {
      id: 'f-valid',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Hardcoded Stripe secret key',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'A live Stripe key is committed in source.',
      suggestion: 'Move the key to an environment variable.',
      confidence: 0.95,
      kind: 'finding',
    },
  ],
};

/** LLM that parks every call until `open()`, so a run stays `running` on demand. */
class GatedLLM extends MockLLMProvider {
  private release!: () => void;
  private readonly gate = new Promise<void>((r) => (this.release = r));
  open(): void {
    this.release();
  }
  override async completeStructured<T>(...args: Parameters<MockLLMProvider['completeStructured']>) {
    await this.gate;
    return super.completeStructured<T>(...(args as never));
  }
}

let repoSeq = 0;
async function setupRepoAndPr(db: PgFixture['handle']['db'], workspaceId: string) {
  const name = `multi-api-${repoSeq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 482,
      title: 'Add rate limiting',
      author: 'marisa.koch',
      branch: 'feat/rl',
      base: 'main',
      headSha: 'a1b2c3d4',
      additions: 1,
      deletions: 0,
      filesCount: 1,
      status: 'needs_review',
      body: 'Add rate limiting.',
    })
    .returning();
  await db.insert(t.prFiles).values({
    prId: pr!.id,
    path: 'src/config.ts',
    additions: 1,
    deletions: 0,
    patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
  });
  return { repo: repo!, pr: pr! };
}

d('multi-agent review (Testcontainers pg)', () => {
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

  function appWith(llm: MockLLMProvider = new MockLLMProvider('openai', { structured: REVIEW_FIXTURE })) {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: llm },
      },
    });
  }

  async function createAgent(app: Awaited<ReturnType<typeof appWith>>, name: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name, provider: 'openai', model: 'gpt-4.1', system_prompt: `prompt ${name}` },
    });
    return res.json() as { id: string; name: string };
  }

  it('AC4/AC12/AC16/AC20/AC21/AC34/AC35/AC40: start, read back, group, accept, rename/delete, history link', async () => {
    const app = await appWith();
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app, 'Alpha');
    const b = await createAgent(app, 'Beta');
    const c = await createAgent(app, 'Gamma-unticked');

    const started = await app.inject({
      method: 'POST',
      url: `/pulls/${pr.id}/multi-agent-runs`,
      payload: { agent_ids: [a.id, b.id] },
    });
    expect(started.statusCode).toBe(200);
    const { id, runs } = started.json();
    expect(runs).toHaveLength(2);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 2 });

    const rows = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.multiAgentRunId, id));
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.agentId).sort()).toEqual([a.id, b.id].sort());

    // Detail is readable again by id (reload). completed_at lands right after the last run.
    let detail = (await app.inject({ method: 'GET', url: `/multi-agent-runs/${id}` })).json();
    for (let i = 0; i < 100 && detail.completed_at === null; i++) {
      await new Promise((r) => setTimeout(r, 25));
      detail = (await app.inject({ method: 'GET', url: `/multi-agent-runs/${id}` })).json();
    }
    expect(detail.agents.map((x: { agent_name: string }) => x.agent_name)).toEqual(['Alpha', 'Beta']);
    expect(detail.pr_number).toBe(482);
    expect(detail.completed_at).not.toBeNull();
    expect(detail.total_duration_ms).not.toBeNull();
    expect(detail.comparable).toBe(true);

    // AC20/AC21: both agents flagged the same spot → one issue naming both findings.
    expect(detail.issues).toHaveLength(1);
    expect(detail.issues[0].finding_ids).toHaveLength(2);
    expect(detail.agents[0].findings).toHaveLength(1);
    expect(detail.agents[1].findings).toHaveLength(1);

    // AC34: accepting one stamps both originals, visible in detail and in the PR reviews.
    const firstId = detail.agents[0].findings[0].id;
    expect((await app.inject({ method: 'POST', url: `/findings/${firstId}/accept` })).statusCode).toBe(200);
    detail = (await app.inject({ method: 'GET', url: `/multi-agent-runs/${id}` })).json();
    expect(detail.agents.every((x: { findings: { accepted_at: string | null }[] }) => x.findings[0]!.accepted_at)).toBe(true);
    const reviews = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })).json();
    expect(reviews.every((r: { findings: { accepted_at: string | null }[]; multi_agent_run_id: string }) => r.findings[0]!.accepted_at && r.multi_agent_run_id === id)).toBe(true);

    // AC35/E10: rename keeps the old name, delete flags it.
    await app.inject({ method: 'PATCH', url: `/agents/${a.id}`, payload: { name: 'Alpha renamed' } });
    detail = (await app.inject({ method: 'GET', url: `/multi-agent-runs/${id}` })).json();
    expect(detail.agents[0].agent_name).toBe('Alpha');
    await app.inject({ method: 'DELETE', url: `/agents/${a.id}` });
    detail = (await app.inject({ method: 'GET', url: `/multi-agent-runs/${id}` })).json();
    expect(detail.agents[0]).toMatchObject({ agent_name: 'Alpha', agent_deleted: true });
    const reviewsAfter = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })).json();
    expect(reviewsAfter.some((r: { agent_deleted: boolean }) => r.agent_deleted)).toBe(true);

    // AC40/E15: history carries the link for grouped runs, null for a legacy run.
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: c.id } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    const history = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` })).json();
    expect(history.filter((r: { multi_agent_run_id: string | null }) => r.multi_agent_run_id === id)).toHaveLength(2);
    expect(history.filter((r: { multi_agent_run_id: string | null }) => r.multi_agent_run_id === null)).toHaveLength(1);

    await app.close();
  });

  it('AC37: a second start while a run is in progress is refused with a link; unknown ids and bodies fail cleanly', async () => {
    const llm = new GatedLLM('openai', { structured: REVIEW_FIXTURE });
    const app = await appWith(llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app, 'Held');

    const first = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/multi-agent-runs`, payload: { agent_ids: [a.id] } });
    expect(first.statusCode).toBe(200);
    const second = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/multi-agent-runs`, payload: { agent_ids: [a.id] } });
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('multi_agent_run_active');
    expect(second.json().error.details).toEqual({ multi_agent_run_id: first.json().id });

    expect((await app.inject({ method: 'POST', url: `/pulls/${pr.id}/multi-agent-runs` })).statusCode).toBe(422);
    expect((await app.inject({ method: 'POST', url: `/pulls/${pr.id}/multi-agent-runs`, payload: { agent_ids: [] } })).statusCode).toBe(422);
    const unknown = await app.inject({
      method: 'POST',
      url: `/pulls/${pr.id}/multi-agent-runs`,
      payload: { agent_ids: ['00000000-0000-4000-8000-000000000000'] },
    });
    expect(unknown.statusCode).toBe(404);

    llm.open();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    await app.close();
  });

  it('AC9/AC10: estimates average the last done runs; agents without one are absent', async () => {
    const app = await appWith();
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app, 'Est-with-runs');
    const b = await createAgent(app, 'Est-no-runs');
    for (const [dur, cost] of [[1000, 0.1], [3000, null]] as const) {
      await pg.handle.db.insert(t.agentRuns).values({
        workspaceId,
        agentId: a.id,
        prId: pr.id,
        status: 'done',
        durationMs: dur,
        costUsd: cost,
      });
    }
    const estimates = (await app.inject({ method: 'GET', url: '/agent-estimates' })).json() as {
      agent_id: string;
      avg_duration_ms: number | null;
      avg_cost_usd: number | null;
      sample_size: number;
    }[];
    expect(estimates.find((e) => e.agent_id === a.id)).toEqual({
      agent_id: a.id,
      avg_duration_ms: 2000,
      avg_cost_usd: 0.1,
      sample_size: 2,
    });
    expect(estimates.find((e) => e.agent_id === b.id)).toBeUndefined();
    await app.close();
  });

  it('E7: a reaped run fails with a reason, and its event is emitted at once', async () => {
    const app = await appWith();
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const [ma] = await pg.handle.db
      .insert(t.multiAgentRuns)
      .values({ workspaceId, prId: pr.id })
      .returning();
    const [run] = await pg.handle.db
      .insert(t.agentRuns)
      .values({ workspaceId, prId: pr.id, status: 'running', agentName: 'Ghost', multiAgentRunId: ma!.id })
      .returning();

    await app.container.reviewService.reapStaleRuns();
    const [after] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, run!.id));
    expect(after!.status).toBe('failed');
    expect(after!.error).toContain('Interrupted');

    const sse = await app.inject({ method: 'GET', url: `/multi-agent-runs/${ma!.id}/events` });
    expect(sse.statusCode).toBe(200);
    expect(sse.payload).toContain('event: run_done');
    expect(sse.payload).toContain(run!.id);
    await app.close();
  });

  it('AC17/NFR1: the multiplexed stream emits settled runs first, then a held run after release, then ends', async () => {
    const llm = new GatedLLM('openai', { structured: REVIEW_FIXTURE });
    const app = await appWith(llm);
    const { pr } = await setupRepoAndPr(pg.handle.db, workspaceId);
    const a = await createAgent(app, 'Streamed');
    const { id, runs } = (
      await app.inject({ method: 'POST', url: `/pulls/${pr.id}/multi-agent-runs`, payload: { agent_ids: [a.id] } })
    ).json();

    const stream = app.inject({ method: 'GET', url: `/multi-agent-runs/${id}/events` });
    llm.open();
    const res = await stream;
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.payload.match(/event: run_done/g)).toHaveLength(1);
    expect(res.payload).toContain(runs[0].run_id);

    // After everything settled, a new subscriber gets the frame at once and the stream completes.
    const again = await app.inject({ method: 'GET', url: `/multi-agent-runs/${id}/events` });
    expect(again.payload.match(/event: run_done/g)).toHaveLength(1);

    const missing = await app.inject({ method: 'GET', url: '/multi-agent-runs/00000000-0000-4000-8000-000000000000/events' });
    expect(missing.statusCode).toBe(404);
    expect(missing.headers['content-type']).toContain('application/json');
    expect(missing.json().error.code).toBe('multi_agent_run_not_found');

    // NFR9 smoke: no key-like field in the detail body.
    const body = (await app.inject({ method: 'GET', url: `/multi-agent-runs/${id}` })).payload;
    expect(body).not.toMatch(/api_?key/i);
    await app.close();
  });
});
