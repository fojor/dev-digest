import type { GitHubClient } from '@devdigest/shared';
import type { LinkedIssueSource } from '../domain/ports.js';
import type { LinkedIssue } from '../domain/types.js';

export interface IssueRef {
  owner: string;
  name: string;
  number: number;
  relation: 'closing' | 'referenced';
}

export interface LinkedIssueReaderDeps {
  github(): Promise<GitHubClient>;
  /** Issue references parsed from the PR body. */
  issueRefs(body: string, repo: { owner: string; name: string }): IssueRef[];
  timeoutMs?: number;
}

const ISSUE_TIMEOUT_MS = 5_000;
const MAX_ATTEMPTS = 3;

/** At most one linked issue of the PR's own repo: GitHub-confirmed closing first, then parsed refs. */
export class GitHubLinkedIssueReader implements LinkedIssueSource {
  constructor(private readonly deps: LinkedIssueReaderDeps) {}

  async firstLinked(
    repo: { owner: string; name: string },
    prNumber: number,
    body: string,
  ): Promise<LinkedIssue | null> {
    try {
      let gh: GitHubClient;
      try {
        gh = await this.deps.github();
      } catch {
        return null;
      }
      const confirmed = await gh.listClosingIssues(repo, prNumber).catch(() => []);
      const parsed = this.deps.issueRefs(body, repo);
      const ordered = [
        ...confirmed.map((c) => ({ ...c, relation: 'closing' as const })),
        ...parsed.filter((r) => r.relation === 'closing'),
        ...parsed.filter((r) => r.relation !== 'closing'),
      ];
      const sameRepo = (r: { owner: string; name: string }) =>
        r.owner.toLowerCase() === repo.owner.toLowerCase() && r.name.toLowerCase() === repo.name.toLowerCase();
      const seen = new Set<number>();
      const candidates: number[] = [];
      for (const r of ordered) {
        if (!sameRepo(r) || seen.has(r.number)) continue;
        seen.add(r.number);
        candidates.push(r.number);
      }
      for (const n of candidates.slice(0, MAX_ATTEMPTS)) {
        const issue = await this.fetchOne(gh, repo, n);
        if (issue) return issue;
      }
      return null;
    } catch {
      return null;
    }
  }

  private async fetchOne(
    gh: GitHubClient,
    repo: { owner: string; name: string },
    n: number,
  ): Promise<LinkedIssue | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), this.deps.timeoutMs ?? ISSUE_TIMEOUT_MS);
      });
      const meta = await Promise.race([gh.getIssue(repo, n), timeout]);
      if (!meta || meta.is_pull_request) return null;
      return { ref: `#${n}`, title: meta.title, body: meta.body ?? '' };
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
