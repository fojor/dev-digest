import { describe, it, expect } from 'vitest';
import {
  agentConfigCanonical,
  canonicalJson,
  caseCanonical,
  datasetCanonical,
  datasetVersionLabel,
  skillConfigCanonical,
} from '../src/modules/eval/domain/fingerprints.js';
import type { EvalCaseInputSnapshot, Expectation } from '../src/modules/eval/domain/types.js';

const input: EvalCaseInputSnapshot = {
  diff: 'd',
  files: ['a.ts'],
  meta: { repo: 'o/r', prNumber: 1, title: 't', base: 'main', headSha: 'abc' },
};
const e: Expectation = { kind: 'must_find', file: 'a.ts', startLine: 1, endLine: 2 };

describe('canonicalJson', () => {
  it('is independent of key order and drops undefined members', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: undefined } })).toBe(canonicalJson({ a: { d: 2 }, b: 1 }));
    expect(canonicalJson({ a: 1 })).toBe('{"a":1}');
  });
});

describe('datasetCanonical', () => {
  it('is independent of case order and changes with expectations (labels included)', () => {
    const a = { id: '1', input, expectations: [e] };
    const b = { id: '2', input, expectations: [e] };
    expect(datasetCanonical([a, b])).toBe(datasetCanonical([b, a]));
    const relabelled = { ...a, expectations: [{ ...e, title: 'x' }] };
    expect(datasetCanonical([relabelled, b])).not.toBe(datasetCanonical([a, b]));
    expect(caseCanonical(a)).not.toBe(caseCanonical(relabelled));
  });

  it('labels a hash as ds-<6 hex>', () => {
    expect(datasetVersionLabel('abcdef0123')).toBe('ds-abcdef');
  });
});

describe('config canonical strings (Definitions, AC-73)', () => {
  const base = {
    provider: 'openai',
    model: 'm',
    systemPrompt: 'p',
    strategy: 'single-pass',
    skills: [{ id: 's1', version: 1 }],
  };

  it('is stable for the same config', () => {
    expect(agentConfigCanonical(base)).toBe(agentConfigCanonical({ ...base }));
  });

  it('changes with a skill version, prompt or skill order', () => {
    const v2 = { ...base, skills: [{ id: 's1', version: 2 }] };
    expect(agentConfigCanonical(v2)).not.toBe(agentConfigCanonical(base));
    expect(agentConfigCanonical({ ...base, systemPrompt: 'q' })).not.toBe(agentConfigCanonical(base));
    const two = { ...base, skills: [{ id: 's1', version: 1 }, { id: 's2', version: 1 }] };
    const swapped = { ...base, skills: [{ id: 's2', version: 1 }, { id: 's1', version: 1 }] };
    expect(agentConfigCanonical(two)).not.toBe(agentConfigCanonical(swapped));
  });

  it('skill canonical changes with the skill version or host fingerprint', () => {
    const s = { skillId: 's', skillVersion: 1, skillBody: 'b', hostAgentId: 'a', hostAgentFingerprint: 'f' };
    expect(skillConfigCanonical(s)).toBe(skillConfigCanonical({ ...s }));
    expect(skillConfigCanonical({ ...s, skillVersion: 2 })).not.toBe(skillConfigCanonical(s));
    expect(skillConfigCanonical({ ...s, hostAgentFingerprint: 'g' })).not.toBe(skillConfigCanonical(s));
  });
});
