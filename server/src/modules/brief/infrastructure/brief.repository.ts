import { and, eq } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { BriefRepository } from '../domain/ports.js';
import type { BriefRecord, LineRange, PullInfo } from '../domain/types.js';
import { parseNewSideRanges } from '../domain/ranges.js';
import { toJson, toRecord } from './mappers.js';

/** `pr_brief` persistence (one JSON document per PR) and the PR's changed line ranges. */
export class DrizzleBriefRepository implements BriefRepository {
  constructor(private readonly db: Db) {}

  async findPull(workspaceId: string, prId: string): Promise<PullInfo | undefined> {
    const [r] = await this.db
      .select({
        id: t.pullRequests.id,
        workspaceId: t.pullRequests.workspaceId,
        repoId: t.pullRequests.repoId,
        number: t.pullRequests.number,
        title: t.pullRequests.title,
        body: t.pullRequests.body,
        headSha: t.pullRequests.headSha,
        owner: t.repos.owner,
        name: t.repos.name,
      })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(and(eq(t.pullRequests.id, prId), eq(t.pullRequests.workspaceId, workspaceId)));
    return r;
  }

  async find(prId: string): Promise<BriefRecord | undefined> {
    const [r] = await this.db.select({ json: t.prBrief.json }).from(t.prBrief).where(eq(t.prBrief.prId, prId));
    return r ? toRecord(r.json) : undefined;
  }

  async save(prId: string, record: BriefRecord): Promise<void> {
    const json = toJson(record);
    await this.db
      .insert(t.prBrief)
      .values({ prId, json })
      .onConflictDoUpdate({ target: t.prBrief.prId, set: { json } });
  }

  /** The patch text never leaves this method: only line numbers are returned. */
  async changedRanges(prId: string): Promise<Map<string, LineRange[]>> {
    const rows = await this.db
      .select({ path: t.prFiles.path, patch: t.prFiles.patch })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId));
    return new Map(rows.map((r) => [r.path, parseNewSideRanges(r.patch)]));
  }
}
