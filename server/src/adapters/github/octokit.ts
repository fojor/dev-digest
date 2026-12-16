import { Octokit } from 'octokit';
import type {
  GitHubClient,
  RepoRef,
  PrMeta,
  PrDetail,
  PrStatus,
  GitHubReviewPayload,
  CreateReviewCommentInput,
  PrReviewComment,
  OpenPrPayload,
  CommitFilesPayload,
  IssueMeta,
  PathPullHistory,
  RepoInfo,
  PullState,
  WorkflowRunMeta,
  RunArtifactRead,
  DirectoryEntry,
} from '@devdigest/shared';
import { unzipSync } from 'fflate';
import { withRetry, withTimeout } from '../../platform/resilience.js';
import { ExternalServiceError } from '../../platform/errors.js';

const TIMEOUT = 30_000;
/** Upper bound of aliased `history(path:)` fields in one GraphQL document. */
const MAX_HISTORY_PATHS = 10;
const ASSOCIATED_PRS_PER_COMMIT = 3;

function mapStatus(state: string, merged: boolean | undefined): PrStatus {
  if (merged) return 'merged';
  if (state === 'closed') return 'closed';
  return 'open';
}

function statusOf(err: unknown): number | undefined {
  const d = (err as { details?: { status?: unknown } } | null)?.details;
  return typeof d?.status === 'number' ? d.status : undefined;
}

/** SDK errors leave the adapter as ExternalServiceError with the facts callers map on. */
function toExternalError(err: unknown): ExternalServiceError {
  if (err instanceof ExternalServiceError) return err;
  const e = err as {
    status?: unknown;
    message?: unknown;
    response?: { headers?: Record<string, string | number | undefined> };
  };
  const status = typeof e.status === 'number' ? e.status : undefined;
  const remaining = e.response?.headers?.['x-ratelimit-remaining'];
  const githubMessage = typeof e.message === 'string' ? e.message : String(err);
  return new ExternalServiceError('GitHub request failed', {
    status,
    githubMessage,
    rateLimited: status === 429 || String(remaining) === '0',
  });
}

/**
 * GitHubClient over Octokit REST — thin. PAT auth (fine-grained).
 * Reads PR list/detail/files/commits/issue; posts reviews; opens PRs.
 */
export class OctokitGitHubClient implements GitHubClient {
  private octokit: Octokit;

  constructor(token: string) {
    this.octokit = new Octokit({ auth: token });
  }

  /** Retry + timeout, then translate SDK errors into ExternalServiceError. */
  private async call<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await withRetry(() => withTimeout(fn(), TIMEOUT));
    } catch (err) {
      throw toExternalError(err);
    }
  }

  async listPullRequests(repo: RepoRef): Promise<PrMeta[]> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          // Fetch open + recently merged/closed (most-recently-updated first) so
          // the list shows which PRs are merged vs still open — not just open.
          const res = await this.octokit.rest.pulls.list({
            owner: repo.owner,
            repo: repo.name,
            state: 'all',
            sort: 'updated',
            direction: 'desc',
            per_page: 50,
          });
          return res.data.map((pr) => ({
            number: pr.number,
            title: pr.title,
            author: pr.user?.login ?? 'unknown',
            branch: pr.head.ref,
            base: pr.base.ref,
            head_sha: pr.head.sha,
            additions: 0,
            deletions: 0,
            files_count: 0, // not present on the list payload; populated by getPullRequest
            status: mapStatus(pr.state, Boolean(pr.merged_at)) as PrStatus,
            opened_at: pr.created_at,
            updated_at: pr.updated_at,
          }));
        })(),
        TIMEOUT,
      ),
    );
  }

  async getPullRequest(repo: RepoRef, n: number): Promise<PrDetail> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const { data: pr } = await this.octokit.rest.pulls.get({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
          });
          // per_page is a page size, not a limit: paginate so PRs with more than
          // 100 files / commits are stored whole (GitHub serves up to 3000 files).
          const files = await this.octokit.paginate(this.octokit.rest.pulls.listFiles, {
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            per_page: 100,
          });
          const commits = await this.octokit.paginate(this.octokit.rest.pulls.listCommits, {
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            per_page: 100,
          });
          const linkedIssue = await this.resolveLinkedIssue(repo, pr.body ?? '');
          return {
            number: pr.number,
            title: pr.title,
            author: pr.user?.login ?? 'unknown',
            branch: pr.head.ref,
            base: pr.base.ref,
            head_sha: pr.head.sha,
            additions: pr.additions,
            deletions: pr.deletions,
            files_count: pr.changed_files,
            status: mapStatus(pr.state, Boolean(pr.merged_at)) as PrStatus,
            opened_at: pr.created_at,
            updated_at: pr.updated_at,
            body: pr.body,
            files: files.map((f) => ({
              path: f.filename,
              additions: f.additions,
              deletions: f.deletions,
              patch: f.patch,
            })),
            commits: commits.map((c) => ({
              sha: c.sha,
              message: c.commit.message,
              author: c.commit.author?.name ?? c.author?.login ?? 'unknown',
              committed_at: c.commit.author?.date,
            })),
            linked_issue: linkedIssue,
          };
        })(),
        TIMEOUT,
      ),
    );
  }

  /** linked issue via regex on PR body (#123 / closes #123). */
  private async resolveLinkedIssue(repo: RepoRef, body: string): Promise<IssueMeta | undefined> {
    const m = body.match(/(?:closes|fixes|resolves)?\s*#(\d+)/i);
    if (!m?.[1]) return undefined;
    try {
      return await this.getIssue(repo, Number(m[1]));
    } catch {
      return undefined;
    }
  }

  async postReview(
    repo: RepoRef,
    n: number,
    review: GitHubReviewPayload,
  ): Promise<{ id: string }> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const res = await this.octokit.rest.pulls.createReview({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            body: review.body,
            event: review.event,
            comments: review.comments?.map((c) => ({
              path: c.path,
              line: c.line,
              body: c.body,
            })),
          });
          return { id: String(res.data.id) };
        })(),
        TIMEOUT,
      ),
    );
  }

  /** Shape an Octokit review-comment payload into our DTO. */
  private mapReviewComment(c: {
    id: number;
    path: string;
    line?: number | null;
    original_line?: number | null;
    side?: string | null;
    body: string;
    user: { login: string } | null;
    created_at: string;
    html_url: string;
    in_reply_to_id?: number;
  }): PrReviewComment {
    return {
      id: c.id,
      path: c.path,
      line: c.line ?? null,
      original_line: c.original_line ?? null,
      side: c.side === 'LEFT' ? 'LEFT' : 'RIGHT',
      body: c.body,
      user: c.user?.login ?? 'unknown',
      created_at: c.created_at,
      html_url: c.html_url,
      in_reply_to_id: c.in_reply_to_id ?? null,
      // GitHub drops `line` when the comment can no longer be placed on the diff.
      is_outdated: c.line == null,
    };
  }

  async listReviewComments(repo: RepoRef, n: number): Promise<PrReviewComment[]> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const res = await this.octokit.rest.pulls.listReviewComments({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            per_page: 100,
          });
          return res.data.map((c) => this.mapReviewComment(c));
        })(),
        TIMEOUT,
      ),
    );
  }

  async createReviewComment(
    repo: RepoRef,
    n: number,
    input: CreateReviewCommentInput,
  ): Promise<PrReviewComment> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          if (input.inReplyTo != null) {
            const res = await this.octokit.rest.pulls.createReplyForReviewComment({
              owner: repo.owner,
              repo: repo.name,
              pull_number: n,
              comment_id: input.inReplyTo,
              body: input.body,
            });
            return this.mapReviewComment(res.data);
          }
          const res = await this.octokit.rest.pulls.createReviewComment({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            commit_id: input.commitId,
            path: input.path,
            line: input.line,
            side: input.side ?? 'RIGHT',
            body: input.body,
          });
          return this.mapReviewComment(res.data);
        })(),
        TIMEOUT,
      ),
    );
  }

  async openPullRequest(
    repo: RepoRef,
    payload: OpenPrPayload,
  ): Promise<{ url: string; number: number }> {
    return this.call(async () => {
      const res = await this.octokit.rest.pulls.create({
        owner: repo.owner,
        repo: repo.name,
        title: payload.title,
        head: payload.head,
        base: payload.base,
        body: payload.body,
      });
      return { url: res.data.html_url, number: res.data.number };
    });
  }

  async commitFiles(
    repo: RepoRef,
    payload: CommitFilesPayload,
  ): Promise<{ branch: string }> {
    return this.call(
      () =>
        (async () => {
          const owner = repo.owner;
          const name = repo.name;
          const g = this.octokit.rest.git;

          // Parent commit: the target branch if it already exists, else the base.
          // `resetToBase` always rebuilds the branch on the base head (force update).
          let parentSha: string;
          let branchExists = false;
          try {
            const ref = await g.getRef({ owner, repo: name, ref: `heads/${payload.branch}` });
            branchExists = true;
            if (payload.resetToBase) {
              const baseRef = await g.getRef({ owner, repo: name, ref: `heads/${payload.base}` });
              parentSha = baseRef.data.object.sha;
            } else {
              parentSha = ref.data.object.sha;
            }
          } catch {
            const baseRef = await g.getRef({ owner, repo: name, ref: `heads/${payload.base}` });
            parentSha = baseRef.data.object.sha;
          }

          // New tree layered on the parent's tree (so unrelated files are kept).
          const parentCommit = await g.getCommit({ owner, repo: name, commit_sha: parentSha });
          const tree = await g.createTree({
            owner,
            repo: name,
            base_tree: parentCommit.data.tree.sha,
            tree: [
              ...payload.files.map((f) => ({
                path: f.path,
                mode: '100644' as const,
                type: 'blob' as const,
                content: f.contents,
              })),
              ...(payload.deletePaths ?? []).map((path) => ({
                path,
                mode: '100644' as const,
                type: 'blob' as const,
                sha: null,
              })),
            ],
          });

          const commit = await g.createCommit({
            owner,
            repo: name,
            message: payload.message,
            tree: tree.data.sha,
            parents: [parentSha],
          });

          if (branchExists) {
            await g.updateRef({
              owner,
              repo: name,
              ref: `heads/${payload.branch}`,
              sha: commit.data.sha,
              force: true,
            });
          } else {
            await g.createRef({
              owner,
              repo: name,
              ref: `refs/heads/${payload.branch}`,
              sha: commit.data.sha,
            });
          }
          return { branch: payload.branch };
        })(),
    );
  }

  async findOpenPr(repo: RepoRef, branch: string): Promise<{ url: string; number: number } | null> {
    return this.call(async () => {
      const res = await this.octokit.rest.pulls.list({
        owner: repo.owner,
        repo: repo.name,
        state: 'open',
        head: `${repo.owner}:${branch}`,
        per_page: 1,
      });
      const pr = res.data[0];
      return pr ? { url: pr.html_url, number: pr.number } : null;
    });
  }

  async getRepoInfo(repo: RepoRef): Promise<RepoInfo> {
    return this.call(async () => {
      const { data } = await this.octokit.rest.repos.get({ owner: repo.owner, repo: repo.name });
      const v = data.visibility;
      const visibility: RepoInfo['visibility'] =
        v === 'public' || v === 'private' || v === 'internal'
          ? v
          : data.private
            ? 'private'
            : 'public';
      return { defaultBranch: data.default_branch, visibility };
    });
  }

  async listActionsSecretNames(repo: RepoRef): Promise<string[] | null> {
    try {
      return await this.call(async () => {
        const res = await this.octokit.rest.actions.listRepoSecrets({
          owner: repo.owner,
          repo: repo.name,
          per_page: 100,
        });
        return res.data.secrets.map((s) => s.name);
      });
    } catch (err) {
      const status = statusOf(err);
      if (status === 403 || status === 404) return null;
      throw err;
    }
  }

  async listDirectory(repo: RepoRef, path: string, ref?: string): Promise<DirectoryEntry[]> {
    try {
      return await this.call(async () => {
        const res = await this.octokit.rest.repos.getContent({
          owner: repo.owner,
          repo: repo.name,
          path,
          ...(ref ? { ref } : {}),
        });
        if (!Array.isArray(res.data)) return [];
        return res.data.map((e) => ({
          name: e.name,
          path: e.path,
          type: e.type === 'dir' ? ('dir' as const) : ('file' as const),
        }));
      });
    } catch (err) {
      if (statusOf(err) === 404) return [];
      throw err;
    }
  }

  async readTextFile(
    repo: RepoRef,
    path: string,
    maxBytes: number,
    ref?: string,
  ): Promise<string | null> {
    try {
      return await this.call(async () => {
        const res = await this.octokit.rest.repos.getContent({
          owner: repo.owner,
          repo: repo.name,
          path,
          ...(ref ? { ref } : {}),
        });
        const d = res.data;
        if (Array.isArray(d) || d.type !== 'file' || !('content' in d) || !d.content) return null;
        if (d.size > maxBytes) return null;
        return Buffer.from(d.content, 'base64').toString('utf8');
      });
    } catch (err) {
      if (statusOf(err) === 404) return null;
      throw err;
    }
  }

  async getPullState(repo: RepoRef, n: number): Promise<PullState> {
    return this.call(async () => {
      const { data } = await this.octokit.rest.pulls.get({
        owner: repo.owner,
        repo: repo.name,
        pull_number: n,
      });
      if (data.merged || data.merged_at) return 'merged';
      return data.state === 'closed' ? 'closed' : 'open';
    });
  }

  async listWorkflowRuns(
    repo: RepoRef,
    workflowFile: string,
    opts: { createdAfter: string | null; limit: number },
  ): Promise<WorkflowRunMeta[]> {
    return this.call(async () => {
      const res = await this.octokit.rest.actions.listWorkflowRuns({
        owner: repo.owner,
        repo: repo.name,
        workflow_id: workflowFile,
        event: 'pull_request',
        status: 'completed',
        per_page: 100,
        ...(opts.createdAfter ? { created: `>=${opts.createdAfter}` } : {}),
      });
      const runs = res.data.workflow_runs.map(
        (r): WorkflowRunMeta => ({
          id: r.id,
          attempt: r.run_attempt ?? 1,
          status: r.status ?? 'completed',
          conclusion: r.conclusion ?? null,
          headSha: r.head_sha,
          repoFullName: r.repository.full_name,
          prNumbers: (r.pull_requests ?? []).map((p) => p.number),
          htmlUrl: r.html_url,
          createdAt: r.created_at,
          runStartedAt: r.run_started_at ?? null,
          updatedAt: r.updated_at,
        }),
      );
      runs.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
      return runs.slice(0, opts.limit);
    });
  }

  async getRunJobUrl(
    repo: RepoRef,
    runId: number,
    attempt: number,
    jobName: string,
  ): Promise<string | null> {
    return this.call(async () => {
      const res = await this.octokit.rest.actions.listJobsForWorkflowRunAttempt({
        owner: repo.owner,
        repo: repo.name,
        run_id: runId,
        attempt_number: attempt,
        per_page: 100,
      });
      const job = res.data.jobs.find((j) => j.name === jobName);
      return job?.html_url ?? null;
    });
  }

  async readRunArtifactFile(
    repo: RepoRef,
    runId: number,
    artifactName: string,
    fileName: string,
    maxBytes: number,
  ): Promise<RunArtifactRead> {
    return this.call(async () => {
      const list = await this.octokit.rest.actions.listWorkflowRunArtifacts({
        owner: repo.owner,
        repo: repo.name,
        run_id: runId,
        name: artifactName,
        per_page: 10,
      });
      const artifact = list.data.artifacts.find((a) => a.name === artifactName && !a.expired);
      if (!artifact) return { kind: 'missing' } as const;
      // Reject by the reported size before downloading anything.
      if (artifact.size_in_bytes > maxBytes) return { kind: 'too_large' } as const;
      const dl = await this.octokit.rest.actions.downloadArtifact({
        owner: repo.owner,
        repo: repo.name,
        artifact_id: artifact.id,
        archive_format: 'zip',
      });
      const bytes = new Uint8Array(dl.data as ArrayBuffer);
      let tooLarge = false;
      const files = unzipSync(bytes, {
        filter: (f) => {
          if (f.name !== fileName) return false;
          if (f.originalSize > maxBytes) {
            tooLarge = true;
            return false;
          }
          return true;
        },
      });
      if (tooLarge) return { kind: 'too_large' } as const;
      const entry = files[fileName];
      if (!entry) return { kind: 'missing' } as const;
      if (entry.byteLength > maxBytes) return { kind: 'too_large' } as const;
      return { kind: 'ok', text: new TextDecoder().decode(entry) } as const;
    });
  }

  async getIssue(repo: RepoRef, n: number): Promise<IssueMeta> {
    const res = await withRetry(() =>
      withTimeout(
        this.octokit.rest.issues.get({ owner: repo.owner, repo: repo.name, issue_number: n }),
        TIMEOUT,
      ),
    );
    return {
      number: res.data.number,
      title: res.data.title,
      body: res.data.body,
      state: res.data.state,
      is_pull_request: res.data.pull_request != null,
    };
  }

  async listClosingIssues(
    repo: RepoRef,
    n: number,
  ): Promise<{ owner: string; name: string; number: number }[]> {
    interface ClosingResponse {
      repository?: {
        pullRequest?: {
          closingIssuesReferences?: {
            nodes?: ({ number: number; repository: { name: string; owner: { login: string } } } | null)[];
          };
        };
      };
    }
    const res = await withRetry(() =>
      withTimeout(
        this.octokit.graphql<ClosingResponse>(
          `query($owner: String!, $name: String!, $n: Int!) {
            repository(owner: $owner, name: $name) {
              pullRequest(number: $n) {
                closingIssuesReferences(first: 10) {
                  nodes { number repository { name owner { login } } }
                }
              }
            }
          }`,
          { owner: repo.owner, name: repo.name, n },
        ),
        TIMEOUT,
      ),
    );
    const nodes = res.repository?.pullRequest?.closingIssuesReferences?.nodes ?? [];
    const out: { owner: string; name: string; number: number }[] = [];
    for (const node of nodes) {
      if (node) out.push({ owner: node.repository.owner.login, name: node.repository.name, number: node.number });
    }
    return out;
  }

  async listMergedPullsForPaths(repo: RepoRef, paths: string[], perPath: number): Promise<PathPullHistory[]> {
    const used = paths.slice(0, MAX_HISTORY_PATHS);
    if (used.length === 0) return [];
    interface PullNode {
      number: number;
      title: string;
      mergedAt: string | null;
      body: string | null;
      author: { login: string } | null;
    }
    interface HistoryResponse {
      repository?: {
        defaultBranchRef?: {
          target?: Record<string, { nodes?: ({ associatedPullRequests?: { nodes?: (PullNode | null)[] } } | null)[] } | undefined>;
        } | null;
      } | null;
    }
    // Aliases and variable names come from the index only; paths travel as variables.
    const decls = used.map((_, i) => `$p${i}: String!`).join(', ');
    const fields = used
      .map(
        (_, i) => `p${i}: history(path: $p${i}, first: $n) {
              nodes { associatedPullRequests(first: ${ASSOCIATED_PRS_PER_COMMIT}) { nodes { number title mergedAt body author { login } } } }
            }`,
      )
      .join('\n');
    const query = `query($owner: String!, $name: String!, $n: Int!, ${decls}) {
      repository(owner: $owner, name: $name) {
        defaultBranchRef { target { ... on Commit { ${fields} } } }
      }
    }`;
    const variables: Record<string, string | number> = { owner: repo.owner, name: repo.name, n: perPath };
    used.forEach((p, i) => {
      variables[`p${i}`] = p;
    });
    let res: HistoryResponse;
    try {
      res = await withRetry(() =>
        withTimeout(this.octokit.graphql<HistoryResponse>(query, variables), TIMEOUT),
      );
    } catch (err) {
      // Spec C16: SDK errors leave the adapter as ExternalServiceError (502), not as a raw Octokit error.
      const status = (err as { status?: unknown }).status;
      throw new ExternalServiceError('GitHub history query failed', {
        status: typeof status === 'number' ? status : undefined,
        message: err instanceof Error ? err.message : String(err),
      });
    }
    const target = res.repository?.defaultBranchRef?.target ?? {};
    return used.map((path, i) => {
      const pulls: PathPullHistory['pulls'] = [];
      for (const commit of target[`p${i}`]?.nodes ?? []) {
        for (const pr of commit?.associatedPullRequests?.nodes ?? []) {
          if (!pr) continue;
          pulls.push({
            number: pr.number,
            title: pr.title,
            author: pr.author?.login ?? 'ghost',
            mergedAt: pr.mergedAt,
            body: pr.body,
          });
        }
      }
      return { path, pulls };
    });
  }

  async currentLogin(): Promise<string> {
    const res = await withRetry(() =>
      withTimeout(this.octokit.rest.users.getAuthenticated(), TIMEOUT),
    );
    return res.data.login;
  }
}
