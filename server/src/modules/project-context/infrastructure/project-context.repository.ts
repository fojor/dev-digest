import { and, asc, countDistinct, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { ContextRepository, RepoLookup } from '../domain/ports.js';
import type { RepoInfo } from '../domain/types.js';

/** Drizzle implementation of the ContextRepository port (roots + attachments per repo). */
export class DrizzleProjectContextRepository implements ContextRepository {
  constructor(private readonly db: Db) {}

  async getRoots(repoId: string): Promise<string[] | null> {
    const [row] = await this.db
      .select({ patterns: t.repoContextRoots.patterns })
      .from(t.repoContextRoots)
      .where(eq(t.repoContextRoots.repoId, repoId));
    return row ? row.patterns : null;
  }

  async setRoots(workspaceId: string, repoId: string, patterns: string[]): Promise<void> {
    await this.db
      .insert(t.repoContextRoots)
      .values({ repoId, workspaceId, patterns })
      .onConflictDoUpdate({
        target: t.repoContextRoots.repoId,
        set: { patterns, updatedAt: new Date() },
      });
  }

  async agentPaths(agentId: string, repoId: string): Promise<string[]> {
    const rows = await this.db
      .select({ path: t.agentContextDocs.path })
      .from(t.agentContextDocs)
      .where(and(eq(t.agentContextDocs.agentId, agentId), eq(t.agentContextDocs.repoId, repoId)))
      .orderBy(asc(t.agentContextDocs.position));
    return rows.map((r) => r.path);
  }

  async skillPaths(skillId: string, repoId: string): Promise<string[]> {
    const rows = await this.db
      .select({ path: t.skillContextDocs.path })
      .from(t.skillContextDocs)
      .where(and(eq(t.skillContextDocs.skillId, skillId), eq(t.skillContextDocs.repoId, repoId)))
      .orderBy(asc(t.skillContextDocs.position));
    return rows.map((r) => r.path);
  }

  async replaceAgentPaths(agentId: string, repoId: string, paths: string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(t.agentContextDocs)
        .where(and(eq(t.agentContextDocs.agentId, agentId), eq(t.agentContextDocs.repoId, repoId)));
      if (paths.length > 0) {
        await tx
          .insert(t.agentContextDocs)
          .values(paths.map((path, position) => ({ agentId, repoId, path, position })));
      }
    });
  }

  async replaceSkillPaths(skillId: string, repoId: string, paths: string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(t.skillContextDocs)
        .where(and(eq(t.skillContextDocs.skillId, skillId), eq(t.skillContextDocs.repoId, repoId)));
      if (paths.length > 0) {
        await tx
          .insert(t.skillContextDocs)
          .values(paths.map((path, position) => ({ skillId, repoId, path, position })));
      }
    });
  }

  async usedByCounts(repoId: string): Promise<Map<string, { agents: number; skills: number }>> {
    const [agentRows, skillRows] = await Promise.all([
      this.db
        .select({ path: t.agentContextDocs.path, n: countDistinct(t.agentContextDocs.agentId) })
        .from(t.agentContextDocs)
        .where(eq(t.agentContextDocs.repoId, repoId))
        .groupBy(t.agentContextDocs.path),
      this.db
        .select({ path: t.skillContextDocs.path, n: countDistinct(t.skillContextDocs.skillId) })
        .from(t.skillContextDocs)
        .where(eq(t.skillContextDocs.repoId, repoId))
        .groupBy(t.skillContextDocs.path),
    ]);
    const out = new Map<string, { agents: number; skills: number }>();
    for (const r of agentRows) out.set(r.path, { agents: Number(r.n), skills: 0 });
    for (const r of skillRows) {
      const cur = out.get(r.path) ?? { agents: 0, skills: 0 };
      out.set(r.path, { ...cur, skills: Number(r.n) });
    }
    return out;
  }
}

/** Workspace-scoped read of the repo row (owner, name, clone path). */
export class DrizzleRepoLookup implements RepoLookup {
  constructor(private readonly db: Db) {}

  async get(workspaceId: string, repoId: string): Promise<RepoInfo | undefined> {
    const [row] = await this.db
      .select({ id: t.repos.id, owner: t.repos.owner, name: t.repos.name, clonePath: t.repos.clonePath })
      .from(t.repos)
      .where(and(eq(t.repos.id, repoId), eq(t.repos.workspaceId, workspaceId)));
    return row;
  }
}
