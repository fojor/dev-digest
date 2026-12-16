import type { CiInstallationView, CiRunView } from '@devdigest/shared';
import { displayState } from '../domain/states.js';
import type { CiFailOn, Installation, RecordedRun } from '../domain/types.js';

export function toRunView(run: RecordedRun): CiRunView {
  const completed = run.status === 'completed';
  return {
    id: run.id,
    repo: run.repo,
    pr_number: run.prNumber,
    agent_id: run.agentId,
    agent_name: run.agentName,
    status: run.status,
    verdict: completed ? run.verdict : null,
    findings: completed
      ? {
          total: run.findingsCount ?? 0,
          critical: run.critical ?? 0,
          warning: run.warning ?? 0,
          suggestion: run.suggestion ?? 0,
        }
      : null,
    cost_usd: completed ? run.costUsd : null,
    duration_ms: run.durationMs,
    ran_at: run.ranAt.toISOString(),
    job_url: run.jobUrl,
  };
}

export function toInstallationView(
  inst: Installation,
  agent: { version: number; ciFailOn: CiFailOn },
  replacedByName: string | null,
  lastRun: RecordedRun | null,
): CiInstallationView {
  return {
    id: inst.id,
    repo: inst.repo,
    repo_id: inst.repoId ?? '',
    target: 'gha',
    state: displayState(inst, agent),
    exported_version: inst.exportedVersion,
    current_version: agent.version,
    exported_fail_on: inst.exportedFailOn,
    replaced_by_agent_name: inst.state === 'replaced' ? replacedByName : null,
    pr_url: inst.prUrl,
    last_run: lastRun
      ? { status: lastRun.status, verdict: lastRun.verdict, ran_at: lastRun.ranAt.toISOString() }
      : null,
    last_rejection:
      inst.lastRejectionReason && inst.lastRejectionAt
        ? { reason: inst.lastRejectionReason, at: inst.lastRejectionAt.toISOString() }
        : null,
    choices: inst.choices,
  };
}
