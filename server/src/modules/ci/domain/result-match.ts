import type { CiResult, RejectionReason, WorkflowRun } from './types.js';

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * AC29: a result is accepted only when repository, PR, commit and agent all
 * match the installation and the workflow run the studio fetched it from.
 */
export function matchResult(
  result: CiResult,
  run: WorkflowRun,
  installation: { repo: string; exportedAgentName: string },
): { ok: true } | { ok: false; reason: RejectionReason } {
  if (!same(result.repository, installation.repo) || !same(result.repository, run.repoFullName)) {
    return { ok: false, reason: 'repository_mismatch' };
  }
  if (!run.prNumbers.includes(result.pr_number)) return { ok: false, reason: 'pr_mismatch' };
  if (result.commit_sha !== run.headSha) return { ok: false, reason: 'commit_mismatch' };
  if (result.agent !== installation.exportedAgentName) return { ok: false, reason: 'agent_mismatch' };
  return { ok: true };
}
