import { describe, it, expect } from 'vitest';
import * as barrel from '../src/vendor/shared/index.js';
import { AgentManifest } from '../src/vendor/shared/contracts/eval-ci.js';
import { CiResultArtifact, CI_RESULT_MAX_BYTES } from '../src/vendor/shared/index.js';

const manifest = {
  name: 'security',
  version: 3,
  provider: 'openrouter',
  model: 'anthropic/claude-sonnet-4',
  system_prompt: 'Review.',
  skills: ['a'],
  strategy: 'auto',
  ci_fail_on: 'critical',
};

const artifact = {
  schema_version: 1,
  repository: 'acme/app',
  pr_number: 7,
  commit_sha: 'a'.repeat(40),
  agent: 'security',
  agent_version: 3,
  model: 'anthropic/claude-sonnet-4',
  runner_version: '1.0.0',
  verdict: 'REQUEST_CHANGES',
  blockers: 1,
  findings_count: 2,
  critical: 1,
  warning: 1,
  suggestion: 0,
  cost_usd: null,
  duration_ms: 1200,
};

describe('AgentManifest (AC6, NFR11)', () => {
  it('rejects a manifest without version', () => {
    const { version: _v, ...rest } = manifest;
    expect(AgentManifest.safeParse(rest).success).toBe(false);
  });
  it('accepts a full manifest', () => {
    expect(AgentManifest.safeParse(manifest).success).toBe(true);
  });
  it('is the same object the barrel exports', () => {
    expect(barrel.AgentManifest).toBe(AgentManifest);
  });
});

describe('CiResultArtifact v1 (AC29)', () => {
  it('accepts a valid artifact', () => {
    expect(CiResultArtifact.safeParse(artifact).success).toBe(true);
  });
  it('rejects an extra key', () => {
    expect(CiResultArtifact.safeParse({ ...artifact, extra: 1 }).success).toBe(false);
  });
  it('rejects a non-40-hex commit_sha', () => {
    expect(CiResultArtifact.safeParse({ ...artifact, commit_sha: 'abc123' }).success).toBe(false);
  });
  it('caps the file at 1 MB', () => {
    expect(CI_RESULT_MAX_BYTES).toBe(1_048_576);
  });
});
