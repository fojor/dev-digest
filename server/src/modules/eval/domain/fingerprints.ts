import type { EvalCaseInputSnapshot, Expectation } from './types.js';

/** Deterministic JSON: object keys sorted, `undefined` members dropped. */
export function canonicalJson(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export interface DatasetCase {
  id: string;
  input: EvalCaseInputSnapshot;
  expectations: Expectation[];
}

/** Canonical text of a dataset: cases sorted by id, labels included (they are expectation content). */
export function datasetCanonical(cases: readonly DatasetCase[]): string {
  const sorted = [...cases].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return canonicalJson(sorted.map((c) => ({ id: c.id, input: c.input, expectations: c.expectations })));
}

/** Canonical text of one case's content (input + expectations) — used to detect "changed". */
export function caseCanonical(c: Pick<DatasetCase, 'input' | 'expectations'>): string {
  return canonicalJson({ input: c.input, expectations: c.expectations });
}

export function datasetVersionLabel(hash: string): string {
  return `ds-${hash.slice(0, 6)}`;
}

export interface AgentConfigFingerprintInput {
  provider: string;
  model: string;
  systemPrompt: string;
  strategy: string;
  /** In prompt order. */
  skills: { id: string; version: number }[];
}

export function agentConfigCanonical(cfg: AgentConfigFingerprintInput): string {
  return canonicalJson({
    provider: cfg.provider,
    model: cfg.model,
    system_prompt: cfg.systemPrompt,
    strategy: cfg.strategy,
    skills: cfg.skills.map((s) => ({ id: s.id, version: s.version })),
  });
}

export interface SkillConfigFingerprintInput {
  skillId: string;
  skillVersion: number;
  skillBody: string;
  hostAgentId: string;
  hostAgentFingerprint: string;
}

export function skillConfigCanonical(cfg: SkillConfigFingerprintInput): string {
  return canonicalJson({
    skill_id: cfg.skillId,
    skill_version: cfg.skillVersion,
    skill_body: cfg.skillBody,
    host_agent_id: cfg.hostAgentId,
    host_agent_fingerprint: cfg.hostAgentFingerprint,
  });
}
