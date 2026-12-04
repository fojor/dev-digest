import type { GitClient } from '@devdigest/shared';
import type { CommitDocs, CommitRead } from '../domain/ports.js';
import type { EntryKind, RepoRef } from '../domain/types.js';

const codeOf = (e: unknown): string | undefined => (e as { code?: unknown } | null)?.code as string | undefined;

/** CommitDocs over the shared GitClient: reads files and tree kinds at a commit, never the working copy. */
export class GitCommitDocs implements CommitDocs {
  /** `git` is a getter so the container's lazy / overridable client is resolved per call. */
  constructor(private readonly gitOf: () => GitClient) {}

  private get git(): GitClient {
    return this.gitOf();
  }

  async entryKinds(repo: RepoRef, sha: string, paths: string[]): Promise<Record<string, EntryKind> | null> {
    try {
      return await this.git.entryKindsAt(repo, sha, paths);
    } catch (e) {
      if (codeOf(e) === 'missing_object') return null;
      throw e;
    }
  }

  async read(repo: RepoRef, sha: string, path: string, maxBytes: number): Promise<CommitRead> {
    try {
      return { kind: 'ok', text: await this.git.showFile(repo, sha, path, maxBytes) };
    } catch (e) {
      switch (codeOf(e)) {
        case 'not_found':
          return { kind: 'missing' };
        case 'too_large':
          return { kind: 'too_large' };
        case 'missing_object':
          return { kind: 'no_object' };
        default:
          throw e;
      }
    }
  }

  async fetchHead(repo: RepoRef, prNumber: number): Promise<void> {
    await this.git.fetchPullHead(repo, prNumber);
  }

  async headSha(repo: RepoRef): Promise<string | null> {
    try {
      return await this.git.currentHead(repo);
    } catch {
      return null;
    }
  }
}
