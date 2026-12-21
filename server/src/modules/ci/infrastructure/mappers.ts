import { CiChoices } from '@devdigest/shared';
import type { ciInstallations } from '../../../db/schema.js';
import type {
  CiFailOn,
  ExportChoices,
  Installation,
  RecordedRun,
  RejectionReason,
  RunStatus,
  Verdict,
} from '../domain/types.js';

type InstallationRow = typeof ciInstallations.$inferSelect;

const FAIL_ON: readonly CiFailOn[] = ['never', 'critical', 'warning', 'any'];
const REJECTIONS: readonly RejectionReason[] = [
  'format',
  'too_large',
  'repository_mismatch',
  'pr_mismatch',
  'commit_mismatch',
  'agent_mismatch',
];
const VERDICTS: readonly Verdict[] = ['APPROVE', 'REQUEST_CHANGES', 'COMMENT'];
const RUN_STATUSES: readonly RunStatus[] = ['completed', 'failed', 'cancelled'];

const DEFAULT_CHOICES: ExportChoices = {
  triggers: ['opened', 'synchronize'],
  post_as: 'github_review',
  install_method: 'pr',
  workflow_override: null,
};

/** The jsonb column is parsed where it enters; a malformed value falls back to the defaults. */
export function parseChoices(value: unknown): ExportChoices {
  const parsed = CiChoices.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_CHOICES;
}

function oneOf<T extends string>(allowed: readonly T[], value: string | null): T | null {
  return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

export function toInstallation(row: InstallationRow): Installation {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    agentId: row.agentId,
    repoId: row.repoId,
    repo: row.repo,
    state: row.state,
    exportedVersion: row.exportedVersion,
    exportedFailOn: oneOf(FAIL_ON, row.exportedFailOn) ?? 'never',
    exportedAgentName: row.exportedAgentName,
    choices: parseChoices(row.choices),
    prNumber: row.prNumber,
    prUrl: row.prUrl,
    exportedAt: row.exportedAt,
    activatedAt: row.activatedAt,
    replacedByAgentId: row.replacedByAgentId,
    ingestAfter: row.ingestAfter,
    lastSyncedAt: row.lastSyncedAt,
    lastSyncError: row.lastSyncError,
    lastRejectionReason: oneOf(REJECTIONS, row.lastRejectionReason),
    lastRejectionAt: row.lastRejectionAt,
  };
}

/** A `ci_runs` row joined with its `agent_runs` row and the agent name. */
export interface RunJoinRow {
  id: string;
  workspaceId: string;
  installationId: string | null;
  agentId: string | null;
  agentName: string | null;
  repo: string;
  prNumber: number | null;
  commitSha: string | null;
  workflowRunId: number;
  runAttempt: number;
  githubUrl: string | null;
  status: string | null;
  verdict: string | null;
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
  ranAt: Date | null;
}

export function toRecordedRun(row: RunJoinRow): RecordedRun {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    installationId: row.installationId ?? '',
    agentId: row.agentId ?? '',
    agentName: row.agentName ?? '',
    repo: row.repo,
    prNumber: row.prNumber ?? 0,
    commitSha: row.commitSha,
    workflowRunId: row.workflowRunId,
    runAttempt: row.runAttempt,
    jobUrl: row.githubUrl,
    status: oneOf(RUN_STATUSES, row.status) ?? 'completed',
    verdict: oneOf(VERDICTS, row.verdict),
    findingsCount: row.findingsCount,
    blockers: row.blockers,
    critical: row.critical,
    warning: row.warning,
    suggestion: row.suggestion,
    costUsd: row.costUsd,
    durationMs: row.durationMs,
    agentVersion: row.agentVersion,
    runnerVersion: row.runnerVersion,
    model: row.model,
    ranAt: row.ranAt ?? new Date(0),
  };
}

/** Status stored on `agent_runs` for a CI run status. */
export function agentRunStatus(status: RunStatus): 'done' | 'failed' | 'cancelled' {
  return status === 'completed' ? 'done' : status;
}

export function encodeCursor(ranAt: Date, id: string): string {
  return Buffer.from(`${ranAt.toISOString()}|${id}`).toString('base64url');
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `null` for a malformed cursor (the caller serves the first page). */
export function decodeCursor(cursor: string): { ranAt: Date; id: string } | null {
  const [iso, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  if (!iso || !id || !UUID.test(id)) return null;
  const ranAt = new Date(iso);
  return Number.isNaN(ranAt.getTime()) ? null : { ranAt, id };
}
