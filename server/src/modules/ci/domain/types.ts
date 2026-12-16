/**
 * ci domain types — plain TS, no I/O. Wizard choices keep the snake_case shape
 * of the stored jsonb column and of the API contract so they round-trip as-is.
 */

export type CiTriggerName = 'opened' | 'synchronize' | 'reopened';
export type PostAs = 'github_review' | 'pr_comment' | 'none';
export type InstallMethod = 'pr' | 'zip';
export type CiFailOn = 'never' | 'critical' | 'warning' | 'any';
export type ReviewStrategyName = 'auto' | 'single-pass' | 'map-reduce';

/** States stored on an installation; `outdated` exists only as a derived display state. */
export type StoredState = 'pr_open' | 'pr_closed' | 'manual' | 'active' | 'replaced';
export type DisplayState = StoredState | 'outdated';

export type RejectionReason =
  | 'format'
  | 'too_large'
  | 'repository_mismatch'
  | 'pr_mismatch'
  | 'commit_mismatch'
  | 'agent_mismatch';

/** Why syncing one installed repo failed (NFR12); stored in `last_sync_error`. */
export type SyncFailure = 'unreachable' | 'rate_limited' | 'permission' | 'not_found' | 'no_token';

export type InstallFailureReason =
  | 'no_token'
  | 'workflow_permission'
  | 'contents_permission'
  | 'repo_unreachable'
  | 'rate_limited';

export type RunStatus = 'completed' | 'failed' | 'cancelled';
export type Verdict = 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT';

/** Last wizard choices (prefill for "Update CI config"). */
export interface ExportChoices {
  triggers: CiTriggerName[];
  post_as: PostAs;
  install_method: InstallMethod;
  workflow_override: string | null;
}

export interface Installation {
  id: string;
  workspaceId: string;
  agentId: string;
  repoId: string | null;
  /** "owner/name" */
  repo: string;
  state: StoredState;
  exportedVersion: number;
  exportedFailOn: CiFailOn;
  exportedAgentName: string;
  choices: ExportChoices;
  prNumber: number | null;
  prUrl: string | null;
  exportedAt: Date;
  activatedAt: Date | null;
  replacedByAgentId: string | null;
  ingestAfter: Date | null;
  lastSyncedAt: Date | null;
  lastSyncError: string | null;
  lastRejectionReason: RejectionReason | null;
  lastRejectionAt: Date | null;
}

export interface AgentForExport {
  id: string;
  name: string;
  version: number;
  provider: string;
  model: string;
  systemPrompt: string;
  strategy: ReviewStrategyName;
  ciFailOn: CiFailOn;
  /** Enabled skills in attach order. */
  skills: { name: string; body: string }[];
}

export interface RepoForExport {
  id: string;
  /** "owner/name" */
  fullName: string;
  owner: string;
  name: string;
  defaultBranch: string;
}

/** Manifest content before it is rendered to YAML (shape of the shared `AgentManifest`). */
export interface ManifestInput {
  name: string;
  version: number;
  provider: 'openrouter';
  model: string;
  system_prompt: string;
  skills: string[];
  strategy: ReviewStrategyName;
  ci_fail_on: CiFailOn;
}

export type CiFileKind = 'manifest' | 'skill' | 'memory' | 'runner' | 'workflow';

export interface CiFile {
  path: string;
  kind: CiFileKind;
  editable: boolean;
  bytes: Uint8Array;
  /** UTF-8 text; null for the runner bundle (only version and size are shown). */
  text: string | null;
  runnerVersion: string | null;
}

/** Files of one export, in AC4 order. */
export interface CiFileSet {
  files: CiFile[];
}

/** One completed workflow run as listed by GitHub. */
export interface WorkflowRun {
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

/** Plain mirror of the result file v1 (`CiResultArtifact`). */
export interface CiResult {
  schema_version: 1;
  repository: string;
  pr_number: number;
  commit_sha: string;
  agent: string;
  agent_version: number;
  model: string;
  runner_version: string;
  verdict: Verdict;
  blockers: number;
  findings_count: number;
  critical: number;
  warning: number;
  suggestion: number;
  cost_usd: number | null;
  duration_ms: number;
}

/** A CI run as stored (one `agent_runs` row + one `ci_runs` row). */
export interface RecordedRun {
  id: string;
  workspaceId: string;
  installationId: string;
  agentId: string;
  agentName: string;
  repo: string;
  prNumber: number;
  commitSha: string | null;
  workflowRunId: number;
  runAttempt: number;
  jobUrl: string | null;
  status: RunStatus;
  verdict: Verdict | null;
  findingsCount: number | null;
  blockers: number | null;
  critical: number | null;
  warning: number | null;
  suggestion: number | null;
  costUsd: number | null;
  durationMs: number | null;
  agentVersion: number | null;
  runnerVersion: string | null;
  model: string | null;
  ranAt: Date;
}

export type NewRecordedRun = Omit<RecordedRun, 'id' | 'agentName'>;

export interface WorkflowIssue {
  line: number;
  rule: 'invalid_yaml' | 'forbidden_trigger' | 'permission_too_broad' | 'permissions_missing' | 'unpinned_action';
}

export interface WorkflowCheckResult {
  errors: WorkflowIssue[];
  warnings: WorkflowIssue[];
}

/** Outcome of a GitHub call that can fail in a way the user must see (AC15). */
export type GhResult<T> = { ok: true; value: T } | { ok: false; reason: InstallFailureReason };
