import { and, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { BlastRepository } from '../domain/ports.js';
import type { ChangedFile, PullRef } from '../domain/types.js';

/** Read-only access to the PR rows the blast read model needs. */
export class DrizzleBlastRepository implements BlastRepository {
  constructor(private readonly db: Db) {}

  async findPull(workspaceId: string, prId: string): Promise<PullRef | undefined> {
    const [r] = await this.db
      .select({
        id: t.pullRequests.id,
        repoId: t.pullRequests.repoId,
        number: t.pullRequests.number,
        headSha: t.pullRequests.headSha,
        owner: t.repos.owner,
        name: t.repos.name,
      })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(and(eq(t.pullRequests.id, prId), eq(t.pullRequests.workspaceId, workspaceId)));
    return r;
  }

  async changedFiles(prId: string): Promise<ChangedFile[]> {
    return this.db
      .select({
        path: t.prFiles.path,
        additions: t.prFiles.additions,
        deletions: t.prFiles.deletions,
      })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId))
      .orderBy(t.prFiles.path);
  }
}
