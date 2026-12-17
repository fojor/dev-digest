import type {
  AgentForExport,
  CiResult,
  Installation,
  GhResult,
  ManifestInput,
  NewRecordedRun,
  RecordedRun,
  RepoForExport,
  StoredState,
  WorkflowRun,
  CiFailOn,
  ExportChoices,
  RejectionReason,
} from './types.js';

// ---------- Persistence ----------

/** Fields written when an export creates or re-exports an installation (unique per agent + repo). */
export interface UpsertInstallation {
  workspaceId: string;
  agentId: string;
  repoId: string | null;
  repo: string;
  state: StoredState;
  exportedVersion: number;
  exportedFailOn: CiFailOn;
  exportedAgentName: string;
  choices: ExportChoices;
  prNumber: number | null;
  prUrl: string | null;
  /** Applied only when the row is created; an existing row keeps its own value. */
  ingestAfter: Date;
}

export interface InstallationPatch {
  state?: StoredState;
  prUrl?: string | null;
  activatedAt?: Date | null;
  replacedByAgentId?: string | null;
  ingestAfter?: Date | null;
  lastSyncedAt?: Date | null;
  lastSyncError?: string | null;
  lastRejectionReason?: RejectionReason | null;
  lastRejectionAt?: Date | null;
}

export interface CiInstallationsRepository {
  listForAgent(workspaceId: string, agentId: string): Promise<Installation[]>;
  listForWorkspace(workspaceId: string): Promise<Installation[]>;
  /** Installations on one repo (case-insensitive "owner/name"), any agent. */
  listByRepo(workspaceId: string, repo: string): Promise<Installation[]>;
  /** States pr_open, active, manual; optionally one agent. */
  listSyncable(workspaceId: string, agentId?: string): Promise<Installation[]>;
  upsert(input: UpsertInstallation): Promise<Installation>;
  update(id: string, patch: InstallationPatch): Promise<void>;
}

export interface RunsPage {
  items: RecordedRun[];
  nextCursor: string | null;
}

export interface CiRunsRepository {
  /** Keys `${workflowRunId}:${runAttempt}` already stored for the repo. */
  knownRunKeys(repo: string, workflowRunIds: number[]): Promise<Set<string>>;
  /** One transaction: agent_runs (source ci, pr_id null) + ci_runs. false = duplicate, nothing written. */
  recordRun(run: NewRecordedRun): Promise<boolean>;
  listPage(workspaceId: string, cursor: string | null, limit: number): Promise<RunsPage>;
  listRecentForAgent(workspaceId: string, agentId: string, limit: number): Promise<RecordedRun[]>;
  /** Latest run per installation id. */
  lastForInstallations(installationIds: string[]): Promise<Map<string, RecordedRun>>;
}

// ---------- Readers over other modules' data (built in platform/ci-adapters.ts) ----------

export interface CiAgentSource {
  get(workspaceId: string, agentId: string): Promise<AgentForExport | null>;
  /** id → name for the given agents (missing ids are absent). */
  names(workspaceId: string, agentIds: string[]): Promise<Map<string, string>>;
}

export interface CiRepoSource {
  get(workspaceId: string, repoId: string): Promise<RepoForExport | null>;
}

// ---------- External systems ----------

export interface CiRepoRef {
  owner: string;
  name: string;
}

export interface CiRepoInfo {
  defaultBranch: string;
  visibility: 'public' | 'private' | 'internal' | 'unknown';
}

export type CiPullState = 'open' | 'closed' | 'merged';

export type CiArtifactRead = { kind: 'ok'; text: string } | { kind: 'missing' } | { kind: 'too_large' };

/**
 * Narrow view of the GitHub client. Methods returning `GhResult` map their
 * failures to a user-visible install reason; the others throw on failure and
 * callers degrade (target check) or mark the installation unreachable (sync).
 */
export interface CiGitHub {
  getRepoInfo(repo: CiRepoRef): Promise<GhResult<CiRepoInfo>>;
  findOpenPr(repo: CiRepoRef, branch: string): Promise<GhResult<{ url: string; number: number } | null>>;
  openPullRequest(
    repo: CiRepoRef,
    payload: { title: string; head: string; base: string; body: string },
  ): Promise<GhResult<{ url: string; number: number }>>;
  commitFiles(
    repo: CiRepoRef,
    payload: {
      branch: string;
      base: string;
      message: string;
      files: { path: string; contents: string }[];
      deletePaths: string[];
      resetToBase: boolean;
    },
  ): Promise<GhResult<{ branch: string }>>;
  /** Secret NAMES only; null when unknown (403/404). */
  listActionsSecretNames(repo: CiRepoRef): Promise<string[] | null>;
  listDirectory(repo: CiRepoRef, path: string, ref?: string): Promise<{ name: string; path: string; type: 'file' | 'dir' }[]>;
  readTextFile(repo: CiRepoRef, path: string, maxBytes: number, ref?: string): Promise<string | null>;
  getPullState(repo: CiRepoRef, n: number): Promise<CiPullState>;
  listWorkflowRuns(
    repo: CiRepoRef,
    workflowFile: string,
    opts: { createdAfter: string | null; limit: number },
  ): Promise<WorkflowRun[]>;
  getRunJobUrl(repo: CiRepoRef, runId: number, attempt: number, jobName: string): Promise<string | null>;
  readRunArtifactFile(
    repo: CiRepoRef,
    runId: number,
    artifactName: string,
    fileName: string,
    maxBytes: number,
  ): Promise<CiArtifactRead>;
}

export type YamlParse =
  | { ok: false; line: number; message: string }
  | { ok: true; value: unknown; lineOf(path: (string | number)[]): number };

export interface YamlCodec {
  parseWithLines(text: string): YamlParse;
  stringify(value: unknown): string;
}

/** Renders the manifest; validates it against the shared `AgentManifest` (infrastructure). */
export interface ManifestCodec {
  render(input: ManifestInput): string;
}

/** Parses the untrusted result file text; null when it is not a valid v1 result (infrastructure, zod). */
export interface ResultParser {
  parse(text: string): CiResult | null;
}

export interface ZipWriter {
  zip(files: { path: string; bytes: Uint8Array }[]): Uint8Array;
}

export interface RunnerBundle {
  read(): Promise<{ bytes: Uint8Array; version: string; sizeBytes: number } | null>;
}

export interface Clock {
  now(): Date;
}

export interface CiLog {
  info(entry: Record<string, unknown>): void;
}
