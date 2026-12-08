import type { GitClient } from '@devdigest/shared';
import {
  MAX_FILE_BYTES,
  isSensitivePath,
  maxLinesFor,
  redactSecretLines,
  selectFactFiles,
  treeListing,
  truncateLines,
} from '../domain/facts.js';
import { buildRepoTree } from '../domain/paths.js';
import type { RepoFactsSource } from '../domain/ports.js';
import type { FactFile, RepoFacts, TourRepo } from '../domain/types.js';

export interface FactsSourceDeps {
  git: () => GitClient;
  ranked(repoId: string, n: number): Promise<string[]>;
  chains(repoId: string): Promise<string[][]>;
  repoMap(repoId: string): Promise<string>;
}

const RANKED_FILES = 40;

/** Gathers the facts at the indexed commit through git objects (never the working tree). */
export class GitRepoFactsSource implements RepoFactsSource {
  constructor(private readonly deps: FactsSourceDeps) {}

  async gather(repo: TourRepo, sha: string): Promise<RepoFacts> {
    const git = this.deps.git();
    const ref = { owner: repo.owner, name: repo.name };
    const tree = buildRepoTree(await git.listFilesAt(ref, sha));
    const [rankedAll, chains, repoMap] = await Promise.all([
      this.deps.ranked(repo.id, RANKED_FILES),
      this.deps.chains(repo.id),
      this.deps.repoMap(repo.id),
    ]);
    const ranked = rankedAll.filter((p) => tree.files.has(p) && !isSensitivePath(p));

    const files: FactFile[] = [];
    for (const sel of selectFactFiles(tree, ranked)) {
      let raw: string;
      try {
        raw = await git.showFile(ref, sha, sel.path, MAX_FILE_BYTES);
      } catch (err) {
        const code = (err as { code?: unknown } | null)?.code;
        if (code === 'not_found' || code === 'too_large') continue;
        throw err;
      }
      files.push({ ...sel, content: truncateLines(redactSecretLines(raw), maxLinesFor(sel.kind)) });
    }
    return {
      repoFullName: repo.fullName,
      sha,
      tree,
      listing: treeListing(tree),
      ranked,
      chains: chains.map((c) => c.filter((p) => !isSensitivePath(p))).filter((c) => c.length > 0),
      repoMap,
      files,
    };
  }
}
