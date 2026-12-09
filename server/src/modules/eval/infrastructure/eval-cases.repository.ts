import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type {
  CaseLastResult,
  EvalCasePatch,
  EvalCasesRepository,
  NewEvalCase,
} from '../domain/ports.js';
import type { EvalCase, OwnerRef } from '../domain/types.js';
import { expectationsToJson, inputToJson, toEvalCase } from './mappers.js';

/** Postgres unique-violation code; drizzle may wrap the driver error in `cause`. */
export function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  return e?.code === '23505' || e?.cause?.code === '23505';
}

/**
 * Drizzle implementation of EvalCasesRepository. Every query is scoped by
 * workspace_id. Deleting a case never touches run results (they keep a frozen copy).
 */
export class DrizzleEvalCasesRepository implements EvalCasesRepository {
  constructor(private readonly db: Db) {}

  async create(input: NewEvalCase): Promise<{ case: EvalCase } | { conflict: string }> {
    try {
      const [row] = await this.db
        .insert(t.evalCases)
        .values({
          workspaceId: input.workspaceId,
          ownerKind: input.owner.kind,
          ownerId: input.owner.id,
          agentId: input.owner.kind === 'agent' ? input.owner.id : null,
          skillId: input.owner.kind === 'skill' ? input.owner.id : null,
          name: input.name,
          status: input.status,
          sourceFindingId: input.sourceFindingId ?? null,
          input: inputToJson(input.input),
          expectations: expectationsToJson(input.expectations),
          notes: input.notes ?? null,
        })
        .returning();
      if (!row) throw new Error('eval case insert returned no row');
      return { case: toEvalCase(row) };
    } catch (err) {
      if (input.sourceFindingId && isUniqueViolation(err)) {
        const [existing] = await this.db
          .select({ id: t.evalCases.id })
          .from(t.evalCases)
          .where(eq(t.evalCases.sourceFindingId, input.sourceFindingId));
        if (existing) return { conflict: existing.id };
      }
      throw err;
    }
  }

  async getById(workspaceId: string, id: string): Promise<EvalCase | undefined> {
    const [row] = await this.db
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)));
    return row ? toEvalCase(row) : undefined;
  }

  async listByOwner(workspaceId: string, owner: OwnerRef): Promise<EvalCase[]> {
    const rows = await this.db
      .select()
      .from(t.evalCases)
      .where(
        and(
          eq(t.evalCases.workspaceId, workspaceId),
          eq(t.evalCases.ownerKind, owner.kind),
          eq(t.evalCases.ownerId, owner.id),
        ),
      )
      .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.id));
    return rows.map(toEvalCase);
  }

  async update(workspaceId: string, id: string, patch: EvalCasePatch): Promise<EvalCase | undefined> {
    const [row] = await this.db
      .update(t.evalCases)
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.expectations !== undefined ? { expectations: expectationsToJson(patch.expectations) } : {}),
        ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)))
      .returning();
    return row ? toEvalCase(row) : undefined;
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.id, id)))
      .returning({ id: t.evalCases.id });
    return rows.length > 0;
  }

  async linksForFindings(
    workspaceId: string,
    findingIds: string[],
  ): Promise<{ findingId: string; caseId: string; owner: OwnerRef }[]> {
    if (findingIds.length === 0) return [];
    const rows = await this.db
      .select({
        findingId: t.evalCases.sourceFindingId,
        caseId: t.evalCases.id,
        ownerKind: t.evalCases.ownerKind,
        ownerId: t.evalCases.ownerId,
      })
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), inArray(t.evalCases.sourceFindingId, findingIds)));
    return rows.flatMap((r) =>
      r.findingId ? [{ findingId: r.findingId, caseId: r.caseId, owner: { kind: r.ownerKind, id: r.ownerId } }] : [],
    );
  }

  /** Latest non-pending result per case from a completed run of any scope (AC-9, AC-53). */
  async lastResults(caseIds: string[]): Promise<Map<string, CaseLastResult>> {
    const out = new Map<string, CaseLastResult>();
    if (caseIds.length === 0) return out;
    const ids = sql.join(
      caseIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    const rows = await this.db.execute<{
      case_id: string;
      run_id: string;
      status: 'passed' | 'failed' | 'errored';
      duration_ms: number | null;
      cost_usd: number | null;
      expected_count: number;
      got_count: number;
    }>(sql`
      SELECT DISTINCT ON (r.case_id)
        r.case_id AS case_id,
        r.run_id AS run_id,
        r.status AS status,
        r.duration_ms AS duration_ms,
        r.cost_usd AS cost_usd,
        (SELECT count(*)::int FROM jsonb_array_elements(r.frozen_expectations) e WHERE e->>'kind' = 'must_find') AS expected_count,
        CASE WHEN r.findings IS NULL THEN 0 ELSE jsonb_array_length(r.findings) END AS got_count
      FROM eval_run_results r
      JOIN eval_runs run ON run.id = r.run_id
      WHERE run.status = 'completed' AND r.status <> 'pending' AND r.case_id IN (${ids})
      ORDER BY r.case_id, run.ran_at DESC
    `);
    for (const r of rows) {
      out.set(r.case_id, {
        runId: r.run_id,
        status: r.status,
        expectedCount: Number(r.expected_count),
        gotCount: Number(r.got_count),
        durationMs: r.duration_ms,
        costUsd: r.cost_usd,
        costPartial: r.cost_usd === null,
      });
    }
    return out;
  }

  async ownersWithCases(workspaceId: string, kind: OwnerRef['kind']): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ ownerId: t.evalCases.ownerId })
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.ownerKind, kind)));
    return rows.map((r) => r.ownerId);
  }
}
