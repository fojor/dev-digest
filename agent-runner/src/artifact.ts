import type { Finding } from '@devdigest/shared';
import { CiResultArtifact } from '@devdigest/shared';
import { RunnerError } from './errors.js';
import { RUNNER_VERSION } from './version.js';

export { RUNNER_VERSION };

export interface BuildResultArtifactInput {
  findings: Finding[];
  costUsd: number | null;
  durationMs: number;
  /** Manifest name of the agent. */
  agent: string;
  agentVersion: number;
  model: string;
  /** "owner/name" */
  repository: string;
  prNumber: number;
  commitSha: string;
  /** Deterministic review event (`payload.event`), never the model's verdict. */
  verdict: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT';
  blockers: number;
}

function severityCounts(findings: Finding[]): { critical: number; warning: number; suggestion: number } {
  const counts = { critical: 0, warning: 0, suggestion: 0 };
  for (const f of findings) {
    if (f.severity === 'CRITICAL') counts.critical++;
    else if (f.severity === 'WARNING') counts.warning++;
    else counts.suggestion++;
  }
  return counts;
}

/**
 * Build + validate the `devdigest-result.json` artifact (v1). Validated
 * against the SAME `CiResultArtifact` Zod contract the studio's ingest path
 * `safeParse`s on the way back in, so a malformed artifact fails loudly here
 * rather than silently on ingest. The schema has no secret-bearing field.
 */
export function buildResultArtifact(input: BuildResultArtifactInput): CiResultArtifact {
  const counts = severityCounts(input.findings);
  const candidate = {
    schema_version: 1,
    repository: input.repository,
    pr_number: input.prNumber,
    commit_sha: input.commitSha,
    agent: input.agent,
    agent_version: input.agentVersion,
    model: input.model,
    runner_version: RUNNER_VERSION,
    verdict: input.verdict,
    blockers: input.blockers,
    findings_count: input.findings.length,
    critical: counts.critical,
    warning: counts.warning,
    suggestion: counts.suggestion,
    cost_usd: input.costUsd,
    duration_ms: Math.max(0, Math.round(input.durationMs)),
  };
  const result = CiResultArtifact.safeParse(candidate);
  if (!result.success) {
    throw new RunnerError(
      `Internal error: built result artifact failed CiResultArtifact validation: ${result.error.message}`,
    );
  }
  return result.data;
}
