import { PullNotFound } from '../domain/errors.js';
import { HISTORY_COMMITS_PER_PATH, buildHistory, pickHistoryPaths, type PriorPr } from '../domain/history.js';
import type { BlastRepository, PullHistorySource } from '../domain/ports.js';

export interface PriorPrsDeps {
  repo: BlastRepository;
  source: PullHistorySource;
}

/** Merged PRs that touched this PR's files. Errors from the source propagate. */
export class PriorPrsService {
  constructor(private readonly deps: PriorPrsDeps) {}

  async forPull(workspaceId: string, prId: string): Promise<PriorPr[]> {
    const pull = await this.deps.repo.findPull(workspaceId, prId);
    if (!pull) throw new PullNotFound();
    const paths = pickHistoryPaths(await this.deps.repo.changedFiles(prId));
    if (paths.length === 0) return [];
    const perPath = await this.deps.source.mergedPullsForPaths(
      { owner: pull.owner, name: pull.name },
      paths,
      HISTORY_COMMITS_PER_PATH,
    );
    return buildHistory(perPath, pull.number);
  }
}
