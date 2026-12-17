import { describe, it, expect } from 'vitest';
import { parse } from 'yaml';
import { AgentManifest } from '@devdigest/shared';
import { createYamlCodec } from '../src/adapters/yaml/index.js';
import { createManifestCodec, createResultParser } from '../src/modules/ci/infrastructure/manifest-codec.js';
import type { ManifestInput } from '../src/modules/ci/domain/types.js';

const input = (over: Partial<ManifestInput> = {}): ManifestInput => ({
  name: 'Security reviewer',
  version: 3,
  provider: 'openrouter',
  model: 'openai/gpt-4.1',
  system_prompt: 'Review the diff.',
  skills: ['sql-injection', 'auth'],
  strategy: 'map-reduce',
  ci_fail_on: 'warning',
  ...over,
});

describe('manifest codec', () => {
  const codec = createManifestCodec(createYamlCodec());

  it('AC6/NFR11: rendered YAML is accepted by the runner schema and keeps every field', () => {
    const parsed = AgentManifest.safeParse(parse(codec.render(input())));
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data).toMatchObject({
      name: 'Security reviewer',
      version: 3,
      provider: 'openrouter',
      model: 'openai/gpt-4.1',
      system_prompt: 'Review the diff.',
      skills: ['sql-injection', 'auth'],
      strategy: 'map-reduce',
      ci_fail_on: 'warning',
    });
  });

  it('E1: an empty skills list renders and parses back as empty', () => {
    const parsed = AgentManifest.parse(parse(codec.render(input({ skills: [] }))));
    expect(parsed.skills).toEqual([]);
  });

  it('NFR11: input the runner schema rejects is not rendered', () => {
    expect(() => codec.render(input({ version: 0 }))).toThrow();
  });
});

describe('result parser', () => {
  const parser = createResultParser();
  const valid = {
    schema_version: 1,
    repository: 'acme/app',
    pr_number: 4,
    commit_sha: 'a'.repeat(40),
    agent: 'Security reviewer',
    agent_version: 3,
    model: 'openai/gpt-4.1',
    runner_version: '1.0.0',
    verdict: 'COMMENT',
    blockers: 0,
    findings_count: 1,
    critical: 0,
    warning: 1,
    suggestion: 0,
    cost_usd: null,
    duration_ms: 1200,
  };

  it('AC29: a valid v1 result parses', () => {
    expect(parser.parse(JSON.stringify(valid))?.repository).toBe('acme/app');
  });

  it('AC29: not JSON, an unknown key or a bad sha all fail the format', () => {
    expect(parser.parse('not json')).toBeNull();
    expect(parser.parse(JSON.stringify({ ...valid, extra: 1 }))).toBeNull();
    expect(parser.parse(JSON.stringify({ ...valid, commit_sha: 'abc' }))).toBeNull();
  });
});
