import { and, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { CiRepoSource } from '../domain/ports.js';
import type { RepoForExport } from '../domain/types.js';

/** Read-only view over the workspace's imported repositories. */
export class DrizzleCiRepoReader implements CiRepoSource {
  constructor(private readonly db: Db) {}

  async get(workspaceId: string, repoId: string): Promise<RepoForExport | null> {
    // A malformed id can never match an imported repo; avoid a uuid cast error.
    if (!/^[0-9a-f-]{36}$/i.test(repoId)) return null;
    const [row] = await this.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return row
      ? { id: row.id, fullName: row.fullName, owner: row.owner, name: row.name, defaultBranch: row.defaultBranch }
      : null;
  }
}
