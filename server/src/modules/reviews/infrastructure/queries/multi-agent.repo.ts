import { and, asc, eq, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import type { Db } from '../../../../db/client.js';
import * as t from '../../../../db/schema.js';
import type {
  AgentRunSample,
  CreateMultiAgentRunInput,
  CreateMultiAgentRunResult,
  MemberStatus,
  MultiAgentMemberRun,
  MultiAgentRunRecord,
} from '../../domain/multi-agent/types.js';

/** Last N done runs per agent that feed the estimates. */
const ESTIMATE_SAMPLE_SIZE = 10;

/**
 * Atomic start: one transaction serialised per PR by an advisory lock, so two
 * clicks or two tabs cannot both pass the "nothing running" check. A multi-agent
 * run is active while any of its agent runs is still `running`.
 */
export async function createMultiAgentRunUnlessActive(
  db: Db,
  input: CreateMultiAgentRunInput,
): Promise<CreateMultiAgentRunResult> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.prId}))`);

    const [active] = await tx
      .select({ id: t.multiAgentRuns.id })
      .from(t.multiAgentRuns)
      .innerJoin(t.agentRuns, eq(t.agentRuns.multiAgentRunId, t.multiAgentRuns.id))
      .where(and(eq(t.multiAgentRuns.prId, input.prId), eq(t.agentRuns.status, 'running')))
      .limit(1);
    if (active) return { kind: 'active' as const, id: active.id };

    const base = Date.now();
    const [created] = await tx
      .insert(t.multiAgentRuns)
      .values({ workspaceId: input.workspaceId, prId: input.prId, ranAt: new Date(base) })
      .returning({ id: t.multiAgentRuns.id });
    const multiAgentRunId = created!.id;

    const runs: { agentId: string; runId: string }[] = [];
    // Distinct, increasing ran_at keeps the agents in the order they were ticked.
    for (const [i, agent] of input.agents.entries()) {
      const [row] = await tx
        .insert(t.agentRuns)
        .values({
          workspaceId: input.workspaceId,
          agentId: agent.id,
          agentName: agent.name,
          prId: input.prId,
          provider: agent.provider,
          model: agent.model,
          status: 'running',
          source: 'local',
          multiAgentRunId,
          ranAt: new Date(base + i),
        })
        .returning({ id: t.agentRuns.id });
      runs.push({ agentId: agent.id, runId: row!.id });
    }
    return { kind: 'created' as const, id: multiAgentRunId, runs };
  });
}

export async function completeMultiAgentRun(db: Db, id: string, at: Date): Promise<void> {
  await db.update(t.multiAgentRuns).set({ completedAt: at }).where(eq(t.multiAgentRuns.id, id));
}

/** Workspace-scoped; joined with the PR for its number and title. */
export async function getMultiAgentRun(
  db: Db,
  workspaceId: string,
  id: string,
): Promise<MultiAgentRunRecord | undefined> {
  const [row] = await db
    .select({
      run: t.multiAgentRuns,
      prNumber: t.pullRequests.number,
      prTitle: t.pullRequests.title,
    })
    .from(t.multiAgentRuns)
    .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.multiAgentRuns.prId))
    .where(and(eq(t.multiAgentRuns.id, id), eq(t.multiAgentRuns.workspaceId, workspaceId)));
  if (!row) return undefined;
  return {
    id: row.run.id,
    workspaceId: row.run.workspaceId,
    prId: row.run.prId,
    prNumber: row.prNumber,
    prTitle: row.prTitle,
    ranAt: row.run.ranAt,
    completedAt: row.run.completedAt,
  };
}

/** Member agent runs (creation order) with their review and findings. */
export async function multiAgentMembers(db: Db, id: string): Promise<MultiAgentMemberRun[]> {
  const runs = await db
    .select()
    .from(t.agentRuns)
    .where(eq(t.agentRuns.multiAgentRunId, id))
    .orderBy(asc(t.agentRuns.ranAt), asc(t.agentRuns.id));
  if (runs.length === 0) return [];

  const runIds = runs.map((r) => r.id);
  const reviews = await db.select().from(t.reviews).where(inArray(t.reviews.runId, runIds));
  const reviewIds = reviews.map((r) => r.id);
  const findings =
    reviewIds.length > 0
      ? await db.select().from(t.findings).where(inArray(t.findings.reviewId, reviewIds))
      : [];

  return runs.map((run) => {
    const review = reviews.find((r) => r.runId === run.id) ?? null;
    return {
      runId: run.id,
      agentId: run.agentId,
      agentName: run.agentName ?? 'Unknown agent',
      agentDeleted: run.agentId === null,
      status: (run.status ?? 'running') as MemberStatus,
      error: run.error,
      durationMs: run.durationMs,
      costUsd: run.costUsd,
      findingsCount: run.findingsCount,
      score: run.score,
      review,
      findings: review ? findings.filter((f) => f.reviewId === review.id) : [],
    };
  });
}

/** Per agent, the last 10 done runs with a known duration (any PR, any source). */
export async function agentRunSamples(db: Db, workspaceId: string): Promise<AgentRunSample[]> {
  const ranked = db
    .select({
      agentId: t.agentRuns.agentId,
      durationMs: t.agentRuns.durationMs,
      costUsd: t.agentRuns.costUsd,
      rn: sql<number>`row_number() over (partition by ${t.agentRuns.agentId} order by ${t.agentRuns.ranAt} desc)`.as('rn'),
    })
    .from(t.agentRuns)
    .where(
      and(
        eq(t.agentRuns.workspaceId, workspaceId),
        eq(t.agentRuns.status, 'done'),
        isNotNull(t.agentRuns.durationMs),
        isNotNull(t.agentRuns.agentId),
      ),
    )
    .as('ranked');
  const rows = await db
    .select({ agentId: ranked.agentId, durationMs: ranked.durationMs, costUsd: ranked.costUsd })
    .from(ranked)
    .where(lte(ranked.rn, ESTIMATE_SAMPLE_SIZE));
  return rows.flatMap((r) =>
    r.agentId !== null && r.durationMs !== null
      ? [{ agentId: r.agentId, durationMs: r.durationMs, costUsd: r.costUsd }]
      : [],
  );
}

export async function multiAgentRunIdForReview(db: Db, reviewId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: t.agentRuns.multiAgentRunId })
    .from(t.reviews)
    .innerJoin(t.agentRuns, eq(t.agentRuns.id, t.reviews.runId))
    .where(eq(t.reviews.id, reviewId));
  return row?.id ?? null;
}
