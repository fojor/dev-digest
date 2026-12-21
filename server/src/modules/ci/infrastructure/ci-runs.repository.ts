import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { CiRunsRepository, RunsPage } from '../domain/ports.js';
import type { NewRecordedRun, RecordedRun } from '../domain/types.js';
import { agentRunStatus, decodeCursor, encodeCursor, toRecordedRun } from './mappers.js';

/** Thrown inside the transaction to roll it back when the run was already recorded. */
class DuplicateRun extends Error {}

const runColumns = {
  id: t.ciRuns.id,
  workspaceId: t.ciRuns.workspaceId,
  installationId: t.ciRuns.ciInstallationId,
  agentId: t.agentRuns.agentId,
  agentName: t.agents.name,
  repo: t.ciRuns.repo,
  prNumber: t.ciRuns.prNumber,
  commitSha: t.ciRuns.commitSha,
  workflowRunId: t.ciRuns.workflowRunId,
  runAttempt: t.ciRuns.runAttempt,
  githubUrl: t.ciRuns.githubUrl,
  status: t.ciRuns.status,
  verdict: t.ciRuns.verdict,
  findingsCount: t.agentRuns.findingsCount,
  blockers: t.agentRuns.blockers,
  critical: t.ciRuns.critical,
  warning: t.ciRuns.warning,
  suggestion: t.ciRuns.suggestion,
  costUsd: t.agentRuns.costUsd,
  durationMs: t.agentRuns.durationMs,
  agentVersion: t.ciRuns.agentVersion,
  runnerVersion: t.ciRuns.runnerVersion,
  model: t.agentRuns.model,
  ranAt: t.ciRuns.ranAt,
};

/**
 * Drizzle implementation of CiRunsRepository. A recorded run is one `agent_runs`
 * row (source 'ci', pr_id NULL — AC47) plus one `ci_runs` row, written together.
 */
export class DrizzleCiRunsRepository implements CiRunsRepository {
  constructor(private readonly db: Db) {}

  async knownRunKeys(repo: string, workflowRunIds: number[]): Promise<Set<string>> {
    if (workflowRunIds.length === 0) return new Set();
    const rows = await this.db
      .select({ id: t.ciRuns.workflowRunId, attempt: t.ciRuns.runAttempt })
      .from(t.ciRuns)
      .where(and(eq(t.ciRuns.repo, repo), inArray(t.ciRuns.workflowRunId, workflowRunIds)));
    return new Set(rows.map((r) => `${r.id}:${r.attempt}`));
  }

  async recordRun(run: NewRecordedRun): Promise<boolean> {
    try {
      await this.db.transaction(async (tx) => {
        const [agentRun] = await tx
          .insert(t.agentRuns)
          .values({
            workspaceId: run.workspaceId,
            agentId: run.agentId,
            prId: null,
            ranAt: run.ranAt,
            provider: 'openrouter',
            model: run.model,
            durationMs: run.durationMs,
            costUsd: run.costUsd,
            status: agentRunStatus(run.status),
            source: 'ci',
            findingsCount: run.findingsCount,
            blockers: run.blockers,
          })
          .returning({ id: t.agentRuns.id });
        if (!agentRun) throw new Error('agent run insert returned no row');
        const inserted = await tx
          .insert(t.ciRuns)
          .values({
            workspaceId: run.workspaceId,
            ciInstallationId: run.installationId || null,
            agentRunId: agentRun.id,
            repo: run.repo,
            prNumber: run.prNumber,
            ranAt: run.ranAt,
            status: run.status,
            githubUrl: run.jobUrl,
            workflowRunId: run.workflowRunId,
            runAttempt: run.runAttempt,
            commitSha: run.commitSha,
            verdict: run.verdict,
            critical: run.critical,
            warning: run.warning,
            suggestion: run.suggestion,
            agentVersion: run.agentVersion,
            runnerVersion: run.runnerVersion,
          })
          .onConflictDoNothing()
          .returning({ id: t.ciRuns.id });
        // Duplicate: roll back so no orphan agent_runs row stays behind.
        if (inserted.length === 0) throw new DuplicateRun();
      });
      return true;
    } catch (err) {
      if (err instanceof DuplicateRun) return false;
      throw err;
    }
  }

  async listPage(workspaceId: string, cursor: string | null, limit: number): Promise<RunsPage> {
    const after = cursor ? decodeCursor(cursor) : null;
    const rows = await this.baseQuery()
      .where(
        and(
          eq(t.ciRuns.workspaceId, workspaceId),
          after
            ? sql`(${t.ciRuns.ranAt}, ${t.ciRuns.id}) < (${after.ranAt.toISOString()}::timestamptz, ${after.id}::uuid)`
            : undefined,
        ),
      )
      .orderBy(desc(t.ciRuns.ranAt), desc(t.ciRuns.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit).map(toRecordedRun);
    const last = page[page.length - 1];
    return {
      items: page,
      nextCursor: rows.length > limit && last ? encodeCursor(last.ranAt, last.id) : null,
    };
  }

  async listRecentForAgent(workspaceId: string, agentId: string, limit: number): Promise<RecordedRun[]> {
    const rows = await this.baseQuery()
      .where(and(eq(t.ciRuns.workspaceId, workspaceId), eq(t.agentRuns.agentId, agentId)))
      .orderBy(desc(t.ciRuns.ranAt), desc(t.ciRuns.id))
      .limit(limit);
    return rows.map(toRecordedRun);
  }

  async lastForInstallations(installationIds: string[]): Promise<Map<string, RecordedRun>> {
    if (installationIds.length === 0) return new Map();
    const rows = await this.db
      .selectDistinctOn([t.ciRuns.ciInstallationId], runColumns)
      .from(t.ciRuns)
      .innerJoin(t.agentRuns, eq(t.agentRuns.id, t.ciRuns.agentRunId))
      .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId))
      .where(inArray(t.ciRuns.ciInstallationId, installationIds))
      .orderBy(t.ciRuns.ciInstallationId, desc(t.ciRuns.ranAt), desc(t.ciRuns.id));
    return new Map(rows.map((r) => [r.installationId ?? '', toRecordedRun(r)]));
  }

  private baseQuery() {
    return this.db
      .select(runColumns)
      .from(t.ciRuns)
      .innerJoin(t.agentRuns, eq(t.agentRuns.id, t.ciRuns.agentRunId))
      .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId));
  }
}
