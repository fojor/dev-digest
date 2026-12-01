import type { PathHistory } from './history.js';
import type { ChangedFile, IndexSnapshot, PullRef, RawBlast } from './types.js';

export interface BlastRepository {
  findPull(workspaceId: string, prId: string): Promise<PullRef | undefined>;
  changedFiles(prId: string): Promise<ChangedFile[]>;
}

/** Read-only view of the repo-intel index (wired by the module factory). */
export interface IndexReader {
  state(repoId: string): Promise<IndexSnapshot>;
  blast(repoId: string, files: string[]): Promise<RawBlast>;
}

/** Merged-PR history of paths, read from GitHub (wired by the module factory). */
export interface PullHistorySource {
  mergedPullsForPaths(
    repo: { owner: string; name: string },
    paths: string[],
    perPath: number,
  ): Promise<PathHistory[]>;
}
