import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type {
  CiInstallationsRepository,
  InstallationPatch,
  UpsertInstallation,
} from '../domain/ports.js';
import type { Installation } from '../domain/types.js';
import { toInstallation } from './mappers.js';

const SYNCABLE = ['pr_open', 'active', 'manual'] as const;

/** Drizzle implementation of CiInstallationsRepository. Every read is scoped by workspace. */
export class DrizzleCiInstallationsRepository implements CiInstallationsRepository {
  constructor(private readonly db: Db) {}

  async listForAgent(workspaceId: string, agentId: string): Promise<Installation[]> {
    const rows = await this.db
      .select()
      .from(t.ciInstallations)
      .where(and(eq(t.ciInstallations.workspaceId, workspaceId), eq(t.ciInstallations.agentId, agentId)))
      .orderBy(asc(t.ciInstallations.exportedAt), asc(t.ciInstallations.id));
    return rows.map(toInstallation);
  }

  async listForWorkspace(workspaceId: string): Promise<Installation[]> {
    const rows = await this.db
      .select()
      .from(t.ciInstallations)
      .where(eq(t.ciInstallations.workspaceId, workspaceId))
      .orderBy(asc(t.ciInstallations.exportedAt), asc(t.ciInstallations.id));
    return rows.map(toInstallation);
  }

  async listByRepo(workspaceId: string, repo: string): Promise<Installation[]> {
    const rows = await this.db
      .select()
      .from(t.ciInstallations)
      .where(
        and(
          eq(t.ciInstallations.workspaceId, workspaceId),
          sql`lower(${t.ciInstallations.repo}) = lower(${repo})`,
        ),
      )
      .orderBy(asc(t.ciInstallations.exportedAt), asc(t.ciInstallations.id));
    return rows.map(toInstallation);
  }

  async listSyncable(workspaceId: string, agentId?: string): Promise<Installation[]> {
    const rows = await this.db
      .select()
      .from(t.ciInstallations)
      .where(
        and(
          eq(t.ciInstallations.workspaceId, workspaceId),
          inArray(t.ciInstallations.state, [...SYNCABLE]),
          agentId ? eq(t.ciInstallations.agentId, agentId) : undefined,
        ),
      )
      .orderBy(asc(t.ciInstallations.exportedAt), asc(t.ciInstallations.id));
    return rows.map(toInstallation);
  }

  async upsert(input: UpsertInstallation): Promise<Installation> {
    const [row] = await this.db
      .insert(t.ciInstallations)
      .values({
        workspaceId: input.workspaceId,
        agentId: input.agentId,
        repoId: input.repoId,
        repo: input.repo,
        targetType: 'gha',
        state: input.state,
        exportedVersion: input.exportedVersion,
        exportedFailOn: input.exportedFailOn,
        exportedAgentName: input.exportedAgentName,
        choices: input.choices,
        prNumber: input.prNumber,
        prUrl: input.prUrl,
        ingestAfter: input.ingestAfter,
      })
      .onConflictDoUpdate({
        target: [t.ciInstallations.agentId, t.ciInstallations.repo],
        // ingestAfter stays: runs already ingested must not be fetched again.
        set: {
          repoId: input.repoId,
          state: input.state,
          exportedVersion: input.exportedVersion,
          exportedFailOn: input.exportedFailOn,
          exportedAgentName: input.exportedAgentName,
          choices: input.choices,
          prNumber: input.prNumber,
          prUrl: input.prUrl,
          exportedAt: sql`now()`,
          replacedByAgentId: null,
        },
      })
      .returning();
    if (!row) throw new Error('ci installation upsert returned no row');
    return toInstallation(row);
  }

  async update(id: string, patch: InstallationPatch): Promise<void> {
    const set: Partial<typeof t.ciInstallations.$inferInsert> = {};
    if (patch.state !== undefined) set.state = patch.state;
    if (patch.prUrl !== undefined) set.prUrl = patch.prUrl;
    if (patch.activatedAt !== undefined) set.activatedAt = patch.activatedAt;
    if (patch.replacedByAgentId !== undefined) set.replacedByAgentId = patch.replacedByAgentId;
    if (patch.ingestAfter !== undefined) set.ingestAfter = patch.ingestAfter;
    if (patch.lastSyncedAt !== undefined) set.lastSyncedAt = patch.lastSyncedAt;
    if (patch.lastSyncError !== undefined) set.lastSyncError = patch.lastSyncError;
    if (patch.lastRejectionReason !== undefined) set.lastRejectionReason = patch.lastRejectionReason;
    if (patch.lastRejectionAt !== undefined) set.lastRejectionAt = patch.lastRejectionAt;
    if (Object.keys(set).length === 0) return;
    await this.db.update(t.ciInstallations).set(set).where(eq(t.ciInstallations.id, id));
  }
}
