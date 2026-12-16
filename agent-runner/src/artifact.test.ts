import { describe, it, expect } from 'vitest';
import type { Finding } from '@devdigest/shared';
import { CiResultArtifact } from '@devdigest/shared';
import { buildResultArtifact } from './artifact.js';
import { RUNNER_VERSION } from './version.js';

const finding = (severity: Finding['severity']): Finding => ({
  id: severity,
  severity,
  category: 'bug',
  title: 't',
  file: 'a.ts',
  start_line: 1,
  end_line: 1,
  rationale: 'r',
  confidence: 0.9,
  kind: 'finding',
});

describe('buildResultArtifact', () => {
  it('builds a v1 artifact that parses with CiResultArtifact', () => {
    const artifact = buildResultArtifact({
      findings: [finding('CRITICAL'), finding('WARNING'), finding('SUGGESTION')],
      costUsd: null,
      durationMs: 1234.6,
      agent: 'Security Reviewer',
      agentVersion: 4,
      model: 'deepseek/deepseek-v4-flash',
      repository: 'acme/widgets',
      prNumber: 7,
      commitSha: 'b'.repeat(40),
      verdict: 'REQUEST_CHANGES',
      blockers: 1,
    });

    expect(CiResultArtifact.safeParse(artifact).success).toBe(true);
    expect(artifact).toMatchObject({
      schema_version: 1,
      runner_version: RUNNER_VERSION,
      findings_count: 3,
      critical: 1,
      warning: 1,
      suggestion: 1,
      cost_usd: null,
      duration_ms: 1235,
    });
  });

  it('the runner version is the package.json version', () => {
    expect(RUNNER_VERSION).toBe('1.0.0');
  });
});
