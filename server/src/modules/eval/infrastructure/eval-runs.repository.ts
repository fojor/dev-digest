import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { EvalRunsRepository, NewFrozenRun } from '../domain/ports.js';
import type { CaseResult, EvalRun, FrozenCase, OwnerRef, RunMetrics, RunStatus } from '../domain/types.js';
import { isUniqueViolation } from './eval-cases.repository.js';
import {
  configToJson,
  expectationsToJson,
  inputToJson,
  resultToJson,
  toCaseResult,
  toEvalRun,
  toFrozenCase,
} from './mappers.js';

const ACTIVE = ['queued', 'running'] as const;

/**
 * Drizzle implementation of EvalRunsRepository.
 *
 * Executor writes (`markRunning`, `saveCaseResult`, `complete`, `fail`) are plain
 * `UPDATE ... WHERE id` statements that report whether a row changed. They never
 * insert or upsert, so a run deleted with its owner cannot reappear (C14).
 * List reads never select `frozen_input`.
 */
export class DrizzleEvalRunsRepository implements EvalRunsRepository {
  constructor(private readonly db: Db) {}

  async createFrozenRun(
    run: NewFrozenRun,
    cases: FrozenCase[],
  ): Promise<{ run: EvalRun } | { conflict: string }> {
    try {
      const id = await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(t.evalRuns)
          .values({
            workspaceId: run.workspaceId,
            ownerKind: run.owner.kind,
            ownerId: run.owner.id,
            agentId: run.owner.kind === 'agent' ? run.owner.id : null,
            skillId: run.owner.kind === 'skill' ? run.owner.id : null,
            scope: run.scope,
            caseId: run.caseId,
            status: 'queued',
            casesDone: 0,
            casesTotal: cases.length,
            datasetVersion: run.datasetVersion,
            caseCount: cases.length,
            configSnapshot: configToJson(run.config),
            configFingerprint: run.config.fingerprint,
            configVersion: run.configVersion,
            trials: 1,
          })
          .returning({ id: t.evalRuns.id });
        if (!row) throw new Error('eval run insert returned no row');
        if (cases.length > 0) {
          await tx.insert(t.evalRunResults).values(
            cases.map((c) => ({
              runId: row.id,
              caseId: c.caseId,
              caseName: c.caseName,
              position: c.position,
              status: 'pending' as const,
              frozenInput: inputToJson(c.input),
              frozenExpectations: expectationsToJson(c.expectations),
              caseFingerprint: c.fingerprint,
            })),
          );
        }
        return row.id;
      });
      const created = await this.getById(run.workspaceId, id);
      if (!created) throw new Error('eval run vanished right after creation');
      return { run: created };
    } catch (err) {
      if (isUniqueViolation(err)) {
        const activeId =
          run.scope === 'full' ? await this.activeFullRunId(run.owner) : await this.activeCaseRunId(run.caseId);
        if (activeId) return { conflict: activeId };
      }
      throw err;
    }
  }

  async getById(workspaceId: string, id: string): Promise<EvalRun | undefined> {
    const [r] = await this.select(and(eq(t.evalRuns.workspaceId, workspaceId), eq(t.evalRuns.id, id)));
    return r;
  }

  async listByOwner(workspaceId: string, owner: OwnerRef, since?: Date, limit = 50): Promise<EvalRun[]> {
    return this.select(
      and(
        eq(t.evalRuns.workspaceId, workspaceId),
        eq(t.evalRuns.ownerKind, owner.kind),
        eq(t.evalRuns.ownerId, owner.id),
        since ? gte(t.evalRuns.ranAt, since) : undefined,
      ),
      limit,
    );
  }

  listRecent(workspaceId: string, limit: number): Promise<EvalRun[]> {
    return this.select(eq(t.evalRuns.workspaceId, workspaceId), limit);
  }

  async results(runId: string): Promise<CaseResult[]> {
    const r = t.evalRunResults;
    const rows = await this.db
      .select({
        id: r.id,
        runId: r.runId,
        caseId: r.caseId,
        caseName: r.caseName,
        position: r.position,
        status: r.status,
        error: r.error,
        frozenExpectations: r.frozenExpectations,
        caseFingerprint: r.caseFingerprint,
        findings: r.findings,
        dropped: r.dropped,
        expectationMatches: r.expectationMatches,
        durationMs: r.durationMs,
        tokensIn: r.tokensIn,
        tokensOut: r.tokensOut,
        costUsd: r.costUsd,
      })
      .from(r)
      .where(eq(r.runId, runId))
      .orderBy(asc(r.position));
    return rows.map(toCaseResult);
  }

  async frozenCases(runId: string): Promise<FrozenCase[]> {
    const rows = await this.db
      .select()
      .from(t.evalRunResults)
      .where(eq(t.evalRunResults.runId, runId))
      .orderBy(asc(t.evalRunResults.position));
    return rows.map(toFrozenCase);
  }

  async activeFullRunId(owner: OwnerRef): Promise<string | undefined> {
    const [row] = await this.db
      .select({ id: t.evalRuns.id })
      .from(t.evalRuns)
      .where(
        and(eq(t.evalRuns.ownerId, owner.id), eq(t.evalRuns.scope, 'full'), inArray(t.evalRuns.status, [...ACTIVE])),
      )
      .limit(1);
    return row?.id;
  }

  private async activeCaseRunId(caseId: string | null): Promise<string | undefined> {
    if (!caseId) return undefined;
    const [row] = await this.db
      .select({ id: t.evalRuns.id })
      .from(t.evalRuns)
      .where(
        and(
          eq(t.evalRuns.caseId, caseId),
          eq(t.evalRuns.scope, 'single_case'),
          inArray(t.evalRuns.status, [...ACTIVE]),
        ),
      )
      .limit(1);
    return row?.id;
  }

  // ---------- executor writes ----------

  async markRunning(runId: string): Promise<boolean> {
    const rows = await this.db
      .update(t.evalRuns)
      .set({ status: 'running' })
      .where(and(eq(t.evalRuns.id, runId), eq(t.evalRuns.status, 'queued')))
      .returning({ id: t.evalRuns.id });
    return rows.length > 0;
  }

  async saveCaseResult(runId: string, result: CaseResult, done: number): Promise<boolean> {
    const json = resultToJson(result);
    return this.db.transaction(async (tx) => {
      const res = await tx
        .update(t.evalRunResults)
        .set({
          status: result.status === 'pending' ? 'errored' : result.status,
          error: result.error ?? null,
          findings: json.findings,
          dropped: json.dropped,
          expectationMatches: json.expectationMatches,
          durationMs: result.durationMs,
          tokensIn: result.tokensIn,
          tokensOut: result.tokensOut,
          costUsd: result.costUsd,
        })
        .where(and(eq(t.evalRunResults.runId, runId), eq(t.evalRunResults.position, result.position)))
        .returning({ id: t.evalRunResults.id });
      const run = await tx
        .update(t.evalRuns)
        .set({ casesDone: done })
        .where(eq(t.evalRuns.id, runId))
        .returning({ id: t.evalRuns.id });
      return res.length > 0 && run.length > 0;
    });
  }

  async complete(
    runId: string,
    status: Extract<RunStatus, 'completed' | 'failed'>,
    metrics: RunMetrics,
    cost: { costUsd: number | null; partial: boolean },
    error?: string,
  ): Promise<boolean> {
    const rows = await this.db
      .update(t.evalRuns)
      .set({
        status,
        error: error ?? null,
        finishedAt: sql`now()`,
        durationMs: sql`(extract(epoch from (now() - ${t.evalRuns.ranAt})) * 1000)::int`,
        recall: metrics.recall,
        precision: metrics.precision,
        groundingPassRate: metrics.groundingPassRate,
        invalidCitations: metrics.invalidCitations,
        casesPassed: metrics.casesPassed,
        casesErrored: metrics.casesErrored,
        tp: metrics.tp,
        fpMustNotFlag: metrics.fpMustNotFlag,
        fpUnlabelled: metrics.fpUnlabelled,
        duplicates: metrics.duplicates,
        costUsd: cost.costUsd,
        costPartial: cost.partial,
      })
      .where(eq(t.evalRuns.id, runId))
      .returning({ id: t.evalRuns.id });
    return rows.length > 0;
  }

  async fail(runId: string, error: string): Promise<boolean> {
    const rows = await this.db
      .update(t.evalRuns)
      .set({ status: 'failed', error, finishedAt: sql`now()` })
      .where(and(eq(t.evalRuns.id, runId), inArray(t.evalRuns.status, [...ACTIVE])))
      .returning({ id: t.evalRuns.id });
    return rows.length > 0;
  }

  async reapInterrupted(): Promise<number> {
    const rows = await this.db
      .update(t.evalRuns)
      .set({ status: 'failed', error: 'interrupted', finishedAt: sql`now()` })
      .where(inArray(t.evalRuns.status, [...ACTIVE]))
      .returning({ id: t.evalRuns.id });
    return rows.length;
  }

  // ---------- reads ----------

  /** Runs newest first with owner / single-case / version-note display fields joined on. */
  private async select(where: SQL | undefined, limit?: number): Promise<EvalRun[]> {
    const q = this.db
      .select({
        run: t.evalRuns,
        agentName: t.agents.name,
        skillName: t.skills.name,
        configNote: t.agentVersions.note,
        caseName: sql<string | null>`CASE WHEN ${t.evalRuns.scope} = 'single_case' THEN (SELECT case_name FROM eval_run_results WHERE run_id = ${t.evalRuns.id} ORDER BY position LIMIT 1) ELSE NULL END`,
      })
      .from(t.evalRuns)
      .leftJoin(t.agents, eq(t.agents.id, t.evalRuns.agentId))
      .leftJoin(t.skills, eq(t.skills.id, t.evalRuns.skillId))
      .leftJoin(
        t.agentVersions,
        and(eq(t.agentVersions.agentId, t.evalRuns.agentId), eq(t.agentVersions.version, t.evalRuns.configVersion)),
      )
      .where(where)
      .orderBy(desc(t.evalRuns.ranAt), desc(t.evalRuns.id));
    const rows = await (limit ? q.limit(limit) : q);
    return rows.map((r) =>
      toEvalRun(r.run, {
        ownerName: r.agentName ?? r.skillName,
        caseName: r.caseName,
        configNote: r.configNote ?? null,
      }),
    );
  }
}
