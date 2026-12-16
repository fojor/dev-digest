import type { z } from 'zod';
import type {
  LLMProvider,
  ModelInfo,
  CompletionRequest,
  CompletionResult,
  StructuredRequest,
  StructuredResult,
  Embedder,
  GitHubClient,
  RepoRef,
  PrMeta,
  PrDetail,
  GitHubReviewPayload,
  CreateReviewCommentInput,
  PrReviewComment,
  PathPullHistory,
  OpenPrPayload,
  CommitFilesPayload,
  RepoInfo,
  PullState,
  WorkflowRunMeta,
  RunArtifactRead,
  DirectoryEntry,
  IssueMeta,
  GitClient,
  CloneOptions,
  UnifiedDiff,
  BlameLine,
  GitCommit,
  CodeIndex,
  CodeMatch,
  CodeSymbol,
  CodeReference,
  AuthProvider,
  AuthUser,
  AuthWorkspace,
  SecretsProvider,
  SecretKey,
} from '@devdigest/shared';
import { parseUnifiedDiff } from './git/diff-parser.js';

/**
 * Deterministic MOCK adapters for tests/dev — NO real network. Each mirrors the
 * adapter interface. The mock LLM returns a caller-supplied fixture (or a default)
 * for completeStructured, so review/grounding flows can be tested end-to-end.
 */

// ---------- Mock LLM ----------
export interface MockLLMOptions {
  models?: ModelInfo[];
  /** Fixture returned by completeStructured (validated against the schema). */
  structured?: unknown;
  /**
   * Per-schemaName fixtures, looked up by req.schemaName (e.g. the conventions
   * extractor's single 'ConventionExtraction' call); falls back to `structured`
   * when no entry matches.
   */
  structuredBySchema?: Record<string, unknown>;
  completionText?: string;
  embedding?: number[];
}

/** Canned answer for the intent classifier's 'IntentClassification' schema. */
const CANNED_INTENT = {
  summary: 'Mock intent: the PR changes configuration handling.',
  in_scope: ['Configuration handling'],
  out_of_scope: ['Unrelated refactors'],
  confidence: 'medium',
};

export class MockLLMProvider implements LLMProvider {
  readonly id: 'openai' | 'anthropic';
  public calls: { method: string; req: unknown }[] = [];

  constructor(
    id: 'openai' | 'anthropic' = 'openai',
    private opts: MockLLMOptions = {},
  ) {
    this.id = id;
  }

  async listModels(): Promise<ModelInfo[]> {
    this.calls.push({ method: 'listModels', req: null });
    return (
      this.opts.models ?? [
        { id: 'gpt-4.1', provider: this.id === 'anthropic' ? 'anthropic' : 'openai' },
      ]
    );
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    this.calls.push({ method: 'complete', req });
    return {
      text: this.opts.completionText ?? 'mock completion',
      model: req.model,
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.001,
    };
  }

  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.calls.push({ method: 'completeStructured', req });
    const fixture =
      this.opts.structuredBySchema?.[req.schemaName] ??
      (req.schemaName === 'IntentClassification' ? CANNED_INTENT : undefined) ??
      this.opts.structured ??
      {};
    const parsed = (req.schema as z.ZodType<T>).safeParse(fixture);
    if (!parsed.success) {
      throw new Error(`MockLLMProvider fixture failed schema: ${parsed.error.message}`);
    }
    return {
      data: parsed.data,
      model: req.model,
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.001,
      raw: JSON.stringify(fixture),
      attempts: 1,
    };
  }

  async embed(texts: string[]): Promise<number[][]> {
    this.calls.push({ method: 'embed', req: texts });
    return texts.map(() => this.opts.embedding ?? new Array(1536).fill(0));
  }
}

// ---------- Mock Embedder ----------
export class MockEmbedder implements Embedder {
  readonly dims = 1536;
  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((_, i) => new Array(1536).fill(0).map((_, j) => (i + j) % 2));
  }
}

// ---------- Mock GitHub ----------
export interface MockGitHubOptions {
  pulls?: PrMeta[];
  detail?: Partial<PrDetail>;
  login?: string;
  /** Existing inline review comments returned by listReviewComments. */
  comments?: PrReviewComment[];
  /** Overrides the fixture returned by listMergedPullsForPaths. */
  history?: PathPullHistory[];
  /** CI export: repository facts (default: `main`, private). */
  repoInfo?: RepoInfo;
  /** Actions secret names; `null` = the token may not list them. Default: none set. */
  secretNames?: string[] | null;
  /** Files by path (default branch) for listDirectory / readTextFile. */
  files?: Record<string, string>;
  /** Pull request states by number (default `open`). */
  pullStates?: Record<number, PullState>;
  /** Workflow runs returned by listWorkflowRuns (any workflow file). */
  runs?: WorkflowRunMeta[];
  /** Artifact reads by `<runId>`; missing key = `{ kind: 'missing' }`. */
  artifacts?: Record<number, RunArtifactRead>;
  /** Job URLs by run id. */
  jobUrls?: Record<number, string>;
  /** Make the named method throw this error (e.g. an ExternalServiceError). */
  failOn?: Partial<Record<'commitFiles' | 'openPullRequest' | 'findOpenPr' | 'getRepoInfo', Error>>;
}

export class MockGitHubClient implements GitHubClient {
  public posted: { n: number; review: GitHubReviewPayload }[] = [];
  public openedPrs: OpenPrPayload[] = [];
  public committed: CommitFilesPayload[] = [];
  public createdComments: CreateReviewCommentInput[] = [];

  constructor(private opts: MockGitHubOptions = {}) {}

  async listPullRequests(_repo: RepoRef): Promise<PrMeta[]> {
    return (
      this.opts.pulls ?? [
        {
          number: 482,
          title: 'Add rate limiting to public API endpoints',
          author: 'marisa.koch',
          branch: 'feat/rate-limit-public',
          base: 'main',
          head_sha: 'a1b2c3d4',
          additions: 247,
          deletions: 38,
          files_count: 9,
          status: 'open',
          opened_at: '2026-06-01T00:00:00Z',
          updated_at: '2026-06-01T03:00:00Z',
        },
      ]
    );
  }

  async getPullRequest(_repo: RepoRef, n: number): Promise<PrDetail> {
    const base: PrDetail = {
      number: n,
      title: 'Add rate limiting to public API endpoints',
      author: 'marisa.koch',
      branch: 'feat/rate-limit-public',
      base: 'main',
      head_sha: 'a1b2c3d4',
      additions: 247,
      deletions: 38,
      files_count: 9,
      status: 'open',
      body: 'Add rate limiting. Closes #471.',
      files: [
        {
          path: 'src/config.ts',
          additions: 4,
          deletions: 0,
          patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
        },
      ],
      commits: [
        { sha: 'a1b2c3d4', message: 'Add limiter', author: 'marisa.koch', committed_at: null },
      ],
      linked_issue: null,
    };
    return { ...base, ...this.opts.detail };
  }

  async postReview(_repo: RepoRef, n: number, review: GitHubReviewPayload): Promise<{ id: string }> {
    this.posted.push({ n, review });
    return { id: `mock-review-${n}` };
  }

  async listReviewComments(_repo: RepoRef, _n: number): Promise<PrReviewComment[]> {
    return this.opts.comments ?? [];
  }

  async createReviewComment(
    _repo: RepoRef,
    _n: number,
    input: CreateReviewCommentInput,
  ): Promise<PrReviewComment> {
    this.createdComments.push(input);
    return {
      id: this.createdComments.length,
      path: input.path,
      line: input.line,
      original_line: input.line,
      side: input.side ?? 'RIGHT',
      body: input.body,
      user: this.opts.login ?? 'mock-user',
      created_at: '2026-06-01T00:00:00Z',
      html_url: `https://github.com/mock/mock/pull/1#discussion_r${this.createdComments.length}`,
      in_reply_to_id: input.inReplyTo ?? null,
      is_outdated: false,
    };
  }

  async openPullRequest(
    _repo: RepoRef,
    payload: OpenPrPayload,
  ): Promise<{ url: string; number: number }> {
    if (this.opts.failOn?.openPullRequest) throw this.opts.failOn.openPullRequest;
    this.openedPrs.push(payload);
    return { url: 'https://github.com/mock/mock/pull/1', number: 1 };
  }

  async commitFiles(_repo: RepoRef, payload: CommitFilesPayload): Promise<{ branch: string }> {
    if (this.opts.failOn?.commitFiles) throw this.opts.failOn.commitFiles;
    this.committed.push(payload);
    return { branch: payload.branch };
  }

  async findOpenPr(_repo: RepoRef, branch: string): Promise<{ url: string; number: number } | null> {
    if (this.opts.failOn?.findOpenPr) throw this.opts.failOn.findOpenPr;
    const pr = this.openedPrs.find((p) => p.head === branch);
    return pr ? { url: 'https://github.com/mock/mock/pull/1', number: 1 } : null;
  }

  async getRepoInfo(_repo: RepoRef): Promise<RepoInfo> {
    if (this.opts.failOn?.getRepoInfo) throw this.opts.failOn.getRepoInfo;
    return this.opts.repoInfo ?? { defaultBranch: 'main', visibility: 'private' };
  }

  async listActionsSecretNames(_repo: RepoRef): Promise<string[] | null> {
    return this.opts.secretNames === undefined ? [] : this.opts.secretNames;
  }

  async listDirectory(_repo: RepoRef, path: string): Promise<DirectoryEntry[]> {
    const prefix = path.endsWith('/') ? path : `${path}/`;
    const seen = new Map<string, DirectoryEntry>();
    for (const p of Object.keys(this.opts.files ?? {})) {
      if (!p.startsWith(prefix)) continue;
      const rest = p.slice(prefix.length);
      const [head, ...tail] = rest.split('/');
      if (!head) continue;
      seen.set(head, {
        name: head,
        path: `${prefix}${head}`,
        type: tail.length > 0 ? 'dir' : 'file',
      });
    }
    return [...seen.values()];
  }

  async readTextFile(_repo: RepoRef, path: string, maxBytes: number): Promise<string | null> {
    const text = this.opts.files?.[path];
    if (text === undefined || Buffer.byteLength(text) > maxBytes) return null;
    return text;
  }

  async getPullState(_repo: RepoRef, n: number): Promise<PullState> {
    return this.opts.pullStates?.[n] ?? 'open';
  }

  async listWorkflowRuns(
    _repo: RepoRef,
    _workflowFile: string,
    opts: { createdAfter: string | null; limit: number },
  ): Promise<WorkflowRunMeta[]> {
    const after = opts.createdAfter ? Date.parse(opts.createdAfter) : -Infinity;
    return (this.opts.runs ?? [])
      .filter((r) => Date.parse(r.createdAt) >= after)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
      .slice(0, opts.limit);
  }

  async getRunJobUrl(
    _repo: RepoRef,
    runId: number,
    _attempt: number,
    _jobName: string,
  ): Promise<string | null> {
    return this.opts.jobUrls?.[runId] ?? null;
  }

  async readRunArtifactFile(
    _repo: RepoRef,
    runId: number,
    _artifactName: string,
    _fileName: string,
    _maxBytes: number,
  ): Promise<RunArtifactRead> {
    return this.opts.artifacts?.[runId] ?? { kind: 'missing' };
  }

  async getIssue(_repo: RepoRef, n: number): Promise<IssueMeta> {
    return { number: n, title: `Issue #${n}`, body: 'mock issue', state: 'open' };
  }

  async listClosingIssues(): Promise<{ owner: string; name: string; number: number }[]> {
    return [];
  }

  /** Fixture: #101 merged (both paths), #102 merged, #103 unmerged. */
  async listMergedPullsForPaths(_repo: RepoRef, paths: string[]): Promise<PathPullHistory[]> {
    const p101 = { number: 101, title: 'Add limiter', author: 'marisa.koch', mergedAt: '2026-05-01T10:00:00Z', body: 'Adds the **limiter**.\n\nMore detail.' };
    const p102 = { number: 102, title: 'Tune buckets', author: 'dev', mergedAt: '2026-05-10T10:00:00Z', body: null };
    const p103 = { number: 103, title: 'WIP rewrite', author: 'dev', mergedAt: null, body: 'not merged' };
    if (this.opts.history) return this.opts.history;
    return paths.slice(0, 2).map((path, i) => ({ path, pulls: i === 0 ? [p101, p103] : [p101, p102] }));
  }

  async currentLogin(): Promise<string> {
    return this.opts.login ?? 'mock-user';
  }
}

// ---------- Mock Git ----------
export interface MockGitOptions {
  diff?: string;
  files?: Record<string, string>;
  /** Files readable via `showFile`, keyed by path (any sha). */
  showFiles?: Record<string, string>;
  /** Kinds returned by `entryKindsAt`, keyed by path; defaults to `file` for every `showFiles` path. */
  entryKinds?: Record<string, 'file' | 'symlink' | 'submodule' | 'dir'>;
  /** Paths returned by `listFilesAt`; defaults to the `showFiles` keys. */
  treeFiles?: string[];
  /** Name-only diff result (drives the incremental indexer's "changed files since X" path). */
  diffNameOnly?: string[];
  /** Override `currentHead()` so tests can simulate "sha unchanged since last index". */
  head?: string;
  /** Head `currentHead()` returns AFTER `sync()` runs — simulates fetch+reset advancing HEAD. */
  syncedHead?: string;
}

export class MockGitClient implements GitClient {
  public cloned: { repo: RepoRef; url: string }[] = [];
  public syncs: { repo: RepoRef; branch: string }[] = [];
  private syncedHead?: string;

  constructor(private opts: MockGitOptions = {}) {}

  clonePathFor(repo: RepoRef): string {
    return `/mock/clones/${repo.owner}/${repo.name}`;
  }
  async clone(repo: RepoRef, url: string, _opts?: CloneOptions): Promise<{ path: string }> {
    this.cloned.push({ repo, url });
    return { path: this.clonePathFor(repo) };
  }
  async fetchPullHead(): Promise<void> {}
  async sync(repo: RepoRef, branch: string): Promise<{ head: string }> {
    this.syncs.push({ repo, branch });
    // After a sync, HEAD advances to syncedHead (or stays at head if unset).
    this.syncedHead = this.opts.syncedHead ?? this.opts.head ?? 'a1b2c3d4';
    return { head: this.syncedHead };
  }
  async currentHead(): Promise<string> {
    return this.syncedHead ?? this.opts.head ?? 'a1b2c3d4';
  }
  async diffNameOnly(): Promise<string[]> {
    return this.opts.diffNameOnly ?? [];
  }
  async diff(): Promise<UnifiedDiff> {
    const raw =
      this.opts.diff ??
      'diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,';
    return parseUnifiedDiff(raw);
  }
  async blame(): Promise<BlameLine[]> {
    return [{ line: 1, sha: 'a1b2c3d4', author: 'marisa.koch', date: '2026-06-01', summary: 'init' }];
  }
  async log(): Promise<GitCommit[]> {
    return [{ sha: 'a1b2c3d4', message: 'init', author: 'marisa.koch', date: '2026-06-01' }];
  }
  async readFile(_repo: RepoRef, path: string): Promise<string> {
    return this.opts.files?.[path] ?? '';
  }
  async showFile(_repo: RepoRef, _sha: string, path: string, maxBytes: number): Promise<string> {
    const content = this.opts.showFiles?.[path];
    if (content === undefined) throw Object.assign(new Error('not found'), { code: 'not_found' });
    if (Buffer.byteLength(content) > maxBytes) {
      throw Object.assign(new Error('too large'), { code: 'too_large' });
    }
    return content;
  }
  async listFilesAt(_repo: RepoRef, _sha: string): Promise<string[]> {
    return [...(this.opts.treeFiles ?? Object.keys(this.opts.showFiles ?? {}))].sort();
  }
  async entryKindsAt(
    _repo: RepoRef,
    _sha: string,
    paths: string[],
  ): Promise<Record<string, 'file' | 'symlink' | 'submodule' | 'dir'>> {
    const out: Record<string, 'file' | 'symlink' | 'submodule' | 'dir'> = {};
    for (const p of paths) {
      const kind = this.opts.entryKinds?.[p] ?? (this.opts.showFiles && p in this.opts.showFiles ? 'file' : undefined);
      if (kind) out[p] = kind;
    }
    return out;
  }
}

// ---------- Mock CodeIndex ----------
export class MockCodeIndex implements CodeIndex {
  async grep(_repo: RepoRef, pattern: string): Promise<CodeMatch[]> {
    return [{ path: 'src/config.ts', line: 12, text: `match for ${pattern}` }];
  }
  async symbols(): Promise<CodeSymbol[]> {
    return [{ path: 'src/middleware/ratelimit.ts', name: 'rateLimit', kind: 'function', line: 25 }];
  }
  async references(_repo: RepoRef, symbol: string): Promise<CodeReference[]> {
    return [{ fromPath: 'src/api/public/index.ts', toSymbol: symbol, line: 23 }];
  }
}

// ---------- Mock Auth / Secrets ----------
export class MockAuthProvider implements AuthProvider {
  constructor(
    private user: AuthUser = { id: 'u1', email: 'you@local', name: 'You' },
    private workspace: AuthWorkspace = { id: 'w1', name: 'default' },
  ) {}
  async currentUser(): Promise<AuthUser> {
    return this.user;
  }
  async currentWorkspace(): Promise<AuthWorkspace> {
    return this.workspace;
  }
}

export class MockSecretsProvider implements SecretsProvider {
  constructor(private secrets: Partial<Record<string, string>> = {}) {}
  async get(key: SecretKey): Promise<string | undefined> {
    return this.secrets[key as string];
  }
}
