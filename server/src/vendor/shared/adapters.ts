import { z } from 'zod';
import type {
  PrMeta,
  PrDetail,
  IssueMeta,
  PrReviewComment,
} from './contracts/platform.js';

/**
 * Adapter interfaces. ALL external calls go behind these interfaces.
 * Real implementations live in `apps/api/src/adapters/*`; mock implementations
 * live alongside for tests/dev (Services depend on the interface, not the impl).
 */

// ---------- LLM ----------
export const ModelInfo = z.object({
  id: z.string(),
  provider: z.enum(['openai', 'anthropic', 'openrouter']),
  label: z.string().nullish(),
  created: z.number().int().nullish(),
  /** Pricing in USD per 1M tokens (when the provider exposes it, e.g. OpenRouter). */
  pricing: z
    .object({ promptPerM: z.number(), completionPerM: z.number() })
    .nullish(),
  /** Max context window in tokens (when the provider exposes it). */
  contextLength: z.number().int().nullish(),
});
export type ModelInfo = z.infer<typeof ModelInfo>;

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CompletionRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface CompletionResult {
  text: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
}

/**
 * Structured-output request. `schema` is a Zod schema; `schemaName` names the
 * tool / json_schema. `maxRetries` controls reprompt-on-error.
 */
export interface StructuredRequest<T> {
  model: string;
  schema: z.ZodType<T>;
  schemaName: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
  /**
   * OpenRouter session id — groups related generations (e.g. all map-reduce
   * chunks of one review) into a session in the OpenRouter dashboard. Sent as
   * the `session_id` body field; ignored by providers that don't support it.
   */
  sessionId?: string;
}

export interface StructuredResult<T> {
  data: T;
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  raw: string;
  attempts: number;
}

export interface LLMProvider {
  readonly id: 'openai' | 'anthropic' | 'openrouter';
  listModels(): Promise<ModelInfo[]>;
  complete(req: CompletionRequest): Promise<CompletionResult>;
  completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>>;
  embed(texts: string[]): Promise<number[][]>;
}

// ---------- Embedder ----------
export interface Embedder {
  /** OpenAI text-embedding-3-small → 1536 dims. */
  embed(texts: string[]): Promise<number[][]>;
  readonly dims: number;
}

// ---------- GitHub (Octokit REST, thin) ----------
export interface RepoRef {
  owner: string;
  name: string;
}

export interface GitHubReviewPayload {
  body: string;
  event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT';
  comments?: { path: string; line: number; body: string }[];
}

/** Create one standalone inline review comment (or a reply to a thread). */
export interface CreateReviewCommentInput {
  /** Head commit the comment pins to (GitHub requires commit_id). */
  commitId: string;
  path: string;
  line: number;
  side?: 'LEFT' | 'RIGHT';
  body: string;
  /** When set, post as a reply to that comment's thread instead of a new one. */
  inReplyTo?: number;
}

export interface OpenPrPayload {
  title: string;
  head: string;
  base: string;
  body: string;
}

/** A single file to write in a commit (path relative to repo root + UTF-8 text). */
export interface CommitFile {
  path: string;
  contents: string;
}

export interface CommitFilesPayload {
  /** Branch to create-or-update with the commit (e.g. "devdigest/ci"). */
  branch: string;
  /** Base branch to fork from when `branch` does not yet exist (e.g. "main"). */
  base: string;
  message: string;
  files: CommitFile[];
  /** Paths to delete in the same commit (e.g. a replaced agent's files). */
  deletePaths?: string[];
  /** Rebuild `branch` on the current `base` head (force update) instead of fast-forwarding. */
  resetToBase?: boolean;
}

/** Repository facts the CI export needs. */
export interface RepoInfo {
  defaultBranch: string;
  visibility: 'public' | 'private' | 'internal' | 'unknown';
}

/** State of a pull request (export-PR tracking). */
export type PullState = 'open' | 'closed' | 'merged';

/** One GitHub Actions workflow run (list view). */
export interface WorkflowRunMeta {
  id: number;
  attempt: number;
  status: string;
  conclusion: string | null;
  headSha: string;
  repoFullName: string;
  prNumbers: number[];
  htmlUrl: string;
  createdAt: string;
  runStartedAt: string | null;
  updatedAt: string;
}

/** Result of reading one file from a run's artifact. */
export type RunArtifactRead =
  | { kind: 'ok'; text: string }
  | { kind: 'missing' }
  | { kind: 'too_large' };

/** One entry of a repository directory listing. */
export interface DirectoryEntry {
  name: string;
  path: string;
  type: 'file' | 'dir';
}

/** A pull request GitHub associates with a commit (merged or not). */
export interface MergedPullRef {
  number: number;
  title: string;
  author: string;
  mergedAt: string | null;
  body: string | null;
}

/** Pull requests that touched one path (via the default branch's commit history). */
export interface PathPullHistory {
  path: string;
  pulls: MergedPullRef[];
}

export interface GitHubClient {
  listPullRequests(repo: RepoRef): Promise<PrMeta[]>;
  getPullRequest(repo: RepoRef, n: number): Promise<PrDetail>;
  postReview(repo: RepoRef, n: number, review: GitHubReviewPayload): Promise<{ id: string }>;
  /** List inline review comments on a PR (for the "Files changed" tab). */
  listReviewComments(repo: RepoRef, n: number): Promise<PrReviewComment[]>;
  /** Create one inline review comment (or reply) on a PR; returns the new comment. */
  createReviewComment(
    repo: RepoRef,
    n: number,
    input: CreateReviewCommentInput,
  ): Promise<PrReviewComment>;
  openPullRequest(repo: RepoRef, payload: OpenPrPayload): Promise<{ url: string; number: number }>;
  /**
   * Commit `files` onto `branch` as ONE atomic commit (Git Data API: blobs →
   * tree → commit → ref). Creates the branch from `base` if missing, else
   * fast-forwards it. Idempotent: re-publishing just adds a new commit.
   */
  commitFiles(repo: RepoRef, payload: CommitFilesPayload): Promise<{ branch: string }>;
  /** The open PR whose head is `branch`, if any (so re-publish reuses it). */
  findOpenPr(repo: RepoRef, branch: string): Promise<{ url: string; number: number } | null>;
  /** Default branch and visibility of a repository. */
  getRepoInfo(repo: RepoRef): Promise<RepoInfo>;
  /**
   * Names (never values) of the repository's Actions secrets; `null` when the
   * token may not list them (403/404) — status unknown.
   */
  listActionsSecretNames(repo: RepoRef): Promise<string[] | null>;
  /** Entries of a directory on the default branch; empty when it does not exist. */
  listDirectory(repo: RepoRef, path: string, ref?: string): Promise<DirectoryEntry[]>;
  /** UTF-8 text of a file (size-capped); `null` when missing or too large. */
  readTextFile(repo: RepoRef, path: string, maxBytes: number, ref?: string): Promise<string | null>;
  /** Open / closed / merged state of a pull request. */
  getPullState(repo: RepoRef, n: number): Promise<PullState>;
  /** Completed `pull_request` runs of a workflow file created at/after `createdAfter`, oldest first. */
  listWorkflowRuns(
    repo: RepoRef,
    workflowFile: string,
    opts: { createdAfter: string | null; limit: number },
  ): Promise<WorkflowRunMeta[]>;
  /** Browser URL of the named job in a run attempt; `null` if the job is not found. */
  getRunJobUrl(repo: RepoRef, runId: number, attempt: number, jobName: string): Promise<string | null>;
  /**
   * Read `fileName` from the zip artifact `artifactName` of a run. Rejects by
   * the artifact's reported size before downloading; an entry larger than
   * `maxBytes` is `too_large`.
   */
  readRunArtifactFile(
    repo: RepoRef,
    runId: number,
    artifactName: string,
    fileName: string,
    maxBytes: number,
  ): Promise<RunArtifactRead>;
  getIssue(repo: RepoRef, n: number): Promise<IssueMeta>;
  /** Issues GitHub itself links as closed by this PR (GraphQL closingIssuesReferences). */
  listClosingIssues(repo: RepoRef, n: number): Promise<{ owner: string; name: string; number: number }[]>;
  /**
   * PRs associated with the last `perPath` default-branch commits of each path
   * (one GraphQL call). Unmerged PRs may appear; callers filter on `mergedAt`.
   */
  listMergedPullsForPaths(repo: RepoRef, paths: string[], perPath: number): Promise<PathPullHistory[]>;
  /** GET /user — for "posting as @user". */
  currentLogin(): Promise<string>;
}

// ---------- Git (simple-git, heavy) ----------
export interface CloneOptions {
  depth?: number;
  branch?: string;
}

export interface DiffHunk {
  file: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  /** Lines present in the *new* file covered by this hunk (for grounding). */
  newLineNumbers: number[];
}

export interface UnifiedDiff {
  raw: string;
  files: { path: string; additions: number; deletions: number; hunks: DiffHunk[] }[];
}

export interface BlameLine {
  line: number;
  sha: string;
  author: string;
  date: string;
  summary: string;
}

export interface GitCommit {
  sha: string;
  message: string;
  author: string;
  date: string;
}

export interface GitClient {
  clone(repo: RepoRef, url: string, opts?: CloneOptions): Promise<{ path: string }>;
  fetchPullHead(repo: RepoRef, n: number): Promise<void>;
  /**
   * Resync an already-cloned repo to the tip of `branch`: fetch from origin and
   * advance the local working tree to `origin/<branch>`. Unlike `clone`'s bare
   * `fetch` (which only moves remote-tracking refs), this moves local HEAD so a
   * subsequent index reflects the latest code. Returns the new HEAD sha.
   */
  sync(repo: RepoRef, branch: string): Promise<{ head: string }>;
  currentHead(repo: RepoRef): Promise<string>;
  diff(repo: RepoRef, base: string, head: string): Promise<UnifiedDiff>;
  /**
   * Names of files changed between two commits (`git diff --name-only base..head`).
   * Two-dot form is intentional — we want files reachable from `head` but not `base`,
   * matching the incremental indexer's "what moved since last_indexed_sha?" semantics.
   * Returns an empty array when the two refs resolve to the same commit.
   */
  diffNameOnly(repo: RepoRef, base: string, head: string): Promise<string[]>;
  blame(repo: RepoRef, path: string): Promise<BlameLine[]>;
  log(repo: RepoRef, path?: string): Promise<GitCommit[]>;
  readFile(repo: RepoRef, path: string): Promise<string>;
  /**
   * Read `path` as of commit `sha` (`git show`). Throws an Error whose `code` is
   * 'not_found' | 'too_large' | 'missing_object' | 'invalid_argument'.
   */
  showFile(repo: RepoRef, sha: string, path: string, maxBytes: number): Promise<string>;
  /**
   * Kind of each path in commit `sha`'s tree (`git ls-tree`). Missing paths are
   * absent from the result. Throws an Error whose `code` is
   * 'missing_object' (commit not in the clone) | 'invalid_argument' (bad sha/path).
   */
  entryKindsAt(
    repo: RepoRef,
    sha: string,
    paths: string[],
  ): Promise<Record<string, 'file' | 'symlink' | 'submodule' | 'dir'>>;
  /**
   * Every non-directory path in commit `sha`'s tree (`git ls-tree -r`), repo-relative
   * with `/` separators. Throws an Error whose `code` is 'missing_object' (commit not
   * in the clone) | 'invalid_argument' (bad sha).
   */
  listFilesAt(repo: RepoRef, sha: string): Promise<string[]>;
  clonePathFor(repo: RepoRef): string;
}

// ---------- CodeIndex (ripgrep + tree-sitter) ----------
export interface CodeMatch {
  path: string;
  line: number;
  text: string;
}

export interface CodeSymbol {
  path: string;
  name: string;
  kind: string;
  line: number;
}

export interface CodeReference {
  fromPath: string;
  toSymbol: string;
  line: number;
}

export interface CodeIndex {
  grep(repo: RepoRef, pattern: string): Promise<CodeMatch[]>;
  symbols(repo: RepoRef): Promise<CodeSymbol[]>;
  references(repo: RepoRef, symbol: string): Promise<CodeReference[]>;
}

// ---------- Auth (pluggable; MVP = LocalNoAuthProvider) ----------
export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface AuthWorkspace {
  id: string;
  name: string;
}

export interface AuthProvider {
  currentUser(req: unknown): Promise<AuthUser>;
  currentWorkspace(req: unknown): Promise<AuthWorkspace>;
}

// ---------- Secrets (pluggable; MVP = LocalSecretsProvider) ----------
export type SecretKey =
  | 'OPENAI_API_KEY'
  | 'ANTHROPIC_API_KEY'
  | 'GITHUB_TOKEN'
  | 'DATABASE_URL'
  | (string & {});

export interface SecretsProvider {
  get(key: SecretKey): Promise<string | undefined>;
  /**
   * Persist a secret (BYO key entered via the UI). Optional — read-only
   * providers (e.g. the env-only MVP backend) may omit it.
   */
  set?(key: SecretKey, value: string): Promise<void>;
}
