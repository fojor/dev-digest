import { z } from 'zod';
import type { Provider, ReviewStrategy } from '@devdigest/shared';
import {
  EvalCaseInput,
  EvalDroppedFinding,
  EvalExpectation,
  EvalExpectations,
  EvalScoredFinding,
} from '@devdigest/shared';
import type { evalCases, evalRunResults, evalRuns } from '../../../db/schema.js';
import type {
  CaseResult,
  CaseStatus,
  DroppedFinding,
  EvalCase,
  EvalCaseInputSnapshot,
  EvalRun,
  Expectation,
  ExpectationMatch,
  FrozenCase,
  RunConfig,
  RunMetrics,
  ScoredFinding,
} from '../domain/types.js';

type CaseRow = typeof evalCases.$inferSelect;
type RunRow = typeof evalRuns.$inferSelect;
type ResultRow = typeof evalRunResults.$inferSelect;

/** Display fields joined onto a run row by the repository read. */
export interface RunRowExtras {
  ownerName: string | null;
  caseName: string | null;
  configNote: string | null;
}

// ---------- jsonb boundary schemas (persisted in snake_case) ----------

/** Persisted config keeps the frozen skill text the executor renders, which the API contract omits. */
const PersistedAgentConfig = z.object({
  kind: z.literal('agent'),
  agent_version: z.number().int(),
  fingerprint: z.string(),
  provider: z.string(),
  model: z.string(),
  strategy: z.string(),
  system_prompt: z.string(),
  skills: z.array(
    z.object({ id: z.string(), name: z.string(), version: z.number().int(), body: z.string().optional() }),
  ),
});

const PersistedSkillConfig = z.object({
  kind: z.literal('skill'),
  skill_id: z.string(),
  skill_version: z.number().int(),
  skill_body: z.string(),
  skill_name: z.string().optional(),
  fingerprint: z.string(),
  host_agent: z.object({
    id: z.string(),
    name: z.string(),
    version: z.number().int(),
    provider: z.string(),
    model: z.string(),
    strategy: z.string(),
    system_prompt: z.string(),
  }),
});

const PersistedConfig = z.discriminatedUnion('kind', [PersistedAgentConfig, PersistedSkillConfig]);
type PersistedConfig = z.infer<typeof PersistedConfig>;

const PersistedMatch = z.object({
  expectation: EvalExpectation,
  matched_finding_index: z.number().int().nullable(),
});

// ---------- expectations / input ----------

function toExpectation(e: EvalExpectation): Expectation {
  return {
    kind: e.kind,
    file: e.file,
    startLine: e.start_line,
    endLine: e.end_line,
    ...(e.severity ? { severity: e.severity } : {}),
    ...(e.category ? { category: e.category } : {}),
    ...(e.title ? { title: e.title } : {}),
    ...(e.note ? { note: e.note } : {}),
  };
}

function fromExpectation(e: Expectation): EvalExpectation {
  return {
    kind: e.kind,
    file: e.file,
    start_line: e.startLine,
    end_line: e.endLine,
    ...(e.severity ? { severity: e.severity } : {}),
    ...(e.category ? { category: e.category } : {}),
    ...(e.title ? { title: e.title } : {}),
    ...(e.note ? { note: e.note } : {}),
  };
}

export const expectationsToJson = (list: Expectation[]): EvalExpectation[] => list.map(fromExpectation);

export const expectationsFromJson = (json: unknown): Expectation[] =>
  EvalExpectations.parse(json).map(toExpectation);

export function inputToJson(i: EvalCaseInputSnapshot): EvalCaseInput {
  return {
    diff: i.diff,
    files: i.files,
    meta: {
      repo: i.meta.repo,
      pr_number: i.meta.prNumber,
      title: i.meta.title,
      ...(i.meta.body !== undefined ? { body: i.meta.body } : {}),
      base: i.meta.base,
      head_sha: i.meta.headSha,
      ...(i.meta.sourceReviewId ? { source_review_id: i.meta.sourceReviewId } : {}),
      ...(i.meta.sourceFindingId ? { source_finding_id: i.meta.sourceFindingId } : {}),
    },
  };
}

export function inputFromJson(json: unknown): EvalCaseInputSnapshot {
  const i = EvalCaseInput.parse(json);
  return {
    diff: i.diff,
    files: i.files,
    meta: {
      repo: i.meta.repo,
      prNumber: i.meta.pr_number,
      title: i.meta.title,
      ...(i.meta.body ? { body: i.meta.body } : {}),
      base: i.meta.base,
      headSha: i.meta.head_sha,
      ...(i.meta.source_review_id ? { sourceReviewId: i.meta.source_review_id } : {}),
      ...(i.meta.source_finding_id ? { sourceFindingId: i.meta.source_finding_id } : {}),
    },
  };
}

// ---------- cases ----------

export function toEvalCase(row: CaseRow): EvalCase {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    owner: { kind: row.ownerKind, id: row.ownerId },
    name: row.name,
    status: row.status as CaseStatus,
    input: inputFromJson(row.input),
    expectations: expectationsFromJson(row.expectations),
    ...(row.notes ? { notes: row.notes } : {}),
    ...(row.sourceFindingId ? { sourceFindingId: row.sourceFindingId } : {}),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// ---------- run config ----------

export function configToJson(c: RunConfig): PersistedConfig {
  if (c.kind === 'agent') {
    return {
      kind: 'agent',
      agent_version: c.agentVersion,
      fingerprint: c.fingerprint,
      provider: c.provider,
      model: c.model,
      strategy: c.strategy,
      system_prompt: c.systemPrompt,
      skills: c.skills.map((s) => ({
        id: s.id,
        name: s.name,
        version: s.version,
        ...(s.body !== undefined ? { body: s.body } : {}),
      })),
    };
  }
  return {
    kind: 'skill',
    skill_id: c.skillId,
    skill_version: c.skillVersion,
    skill_body: c.skillBody,
    ...(c.skillName ? { skill_name: c.skillName } : {}),
    fingerprint: c.fingerprint,
    host_agent: {
      id: c.hostAgent.id,
      name: c.hostAgent.name,
      version: c.hostAgent.version,
      provider: c.hostAgent.provider,
      model: c.hostAgent.model,
      strategy: c.hostAgent.strategy,
      system_prompt: c.hostAgent.systemPrompt,
    },
  };
}

export function configFromJson(json: unknown): RunConfig {
  const c = PersistedConfig.parse(json);
  if (c.kind === 'agent') {
    return {
      kind: 'agent',
      agentVersion: c.agent_version,
      fingerprint: c.fingerprint,
      provider: c.provider as Provider,
      model: c.model,
      strategy: c.strategy as ReviewStrategy,
      systemPrompt: c.system_prompt,
      skills: c.skills.map((s) => ({
        id: s.id,
        name: s.name,
        version: s.version,
        ...(s.body !== undefined ? { body: s.body } : {}),
      })),
    };
  }
  return {
    kind: 'skill',
    skillId: c.skill_id,
    skillVersion: c.skill_version,
    skillBody: c.skill_body,
    ...(c.skill_name ? { skillName: c.skill_name } : {}),
    fingerprint: c.fingerprint,
    hostAgent: {
      id: c.host_agent.id,
      name: c.host_agent.name,
      version: c.host_agent.version,
      provider: c.host_agent.provider as Provider,
      model: c.host_agent.model,
      strategy: c.host_agent.strategy as ReviewStrategy,
      systemPrompt: c.host_agent.system_prompt,
    },
  };
}

// ---------- runs ----------

export function metricsFromRow(row: RunRow): RunMetrics | null {
  // Metrics are written together by `complete`; `cases_passed` null = not completed yet.
  if (row.casesPassed === null) return null;
  return {
    recall: row.recall,
    precision: row.precision,
    groundingPassRate: row.groundingPassRate,
    invalidCitations: row.invalidCitations ?? 0,
    casesPassed: row.casesPassed,
    casesTotal: row.caseCount,
    casesErrored: row.casesErrored ?? 0,
    tp: row.tp ?? 0,
    fpMustNotFlag: row.fpMustNotFlag ?? 0,
    fpUnlabelled: row.fpUnlabelled ?? 0,
    duplicates: row.duplicates ?? 0,
  };
}

export function toEvalRun(row: RunRow, extras?: RunRowExtras): EvalRun {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    owner: { kind: row.ownerKind, id: row.ownerId },
    ...(extras?.ownerName ? { ownerName: extras.ownerName } : {}),
    ...(extras?.caseName ? { caseName: extras.caseName } : {}),
    ...(extras ? { configNote: extras.configNote } : {}),
    scope: row.scope,
    caseId: row.caseId,
    status: row.status,
    ...(row.error ? { error: row.error } : {}),
    startedAt: row.ranAt,
    ...(row.finishedAt ? { finishedAt: row.finishedAt } : {}),
    durationMs: row.durationMs,
    progress: { done: row.casesDone, total: row.casesTotal },
    datasetVersion: row.datasetVersion,
    caseCount: row.caseCount,
    config: configFromJson(row.configSnapshot),
    metrics: metricsFromRow(row),
    costUsd: row.costUsd,
    costPartial: row.costPartial,
    trials: 1,
  };
}

// ---------- results ----------

const scoredToJson = (f: ScoredFinding): EvalScoredFinding => ({
  file: f.file,
  start_line: f.startLine,
  end_line: f.endLine,
  title: f.title,
  severity: f.severity,
  category: f.category,
  rationale: f.rationale,
  classification: f.classification,
});

const scoredFromJson = (f: EvalScoredFinding): ScoredFinding => ({
  file: f.file,
  startLine: f.start_line,
  endLine: f.end_line,
  title: f.title,
  severity: f.severity,
  category: f.category,
  rationale: f.rationale,
  classification: f.classification,
});

const droppedToJson = (d: DroppedFinding): EvalDroppedFinding => ({
  finding: {
    file: d.finding.file,
    start_line: d.finding.startLine,
    end_line: d.finding.endLine,
    title: d.finding.title,
  },
  reason: d.reason,
});

const droppedFromJson = (d: EvalDroppedFinding): DroppedFinding => ({
  finding: {
    file: d.finding.file,
    startLine: d.finding.start_line,
    endLine: d.finding.end_line,
    title: d.finding.title,
  },
  reason: d.reason,
});

/** The jsonb columns written when a case finishes. */
export function resultToJson(r: CaseResult) {
  return {
    findings: r.findings.map(scoredToJson),
    dropped: r.dropped.map(droppedToJson),
    expectationMatches: r.expectations.map((m) => ({
      expectation: fromExpectation(m),
      matched_finding_index: m.matchedFindingIndex,
    })),
  };
}

export function toCaseResult(row: Omit<ResultRow, 'frozenInput'>): CaseResult {
  const frozen = expectationsFromJson(row.frozenExpectations);
  const matches = row.expectationMatches
    ? z.array(PersistedMatch).parse(row.expectationMatches)
    : null;
  const expectations: ExpectationMatch[] = matches
    ? matches.map((m) => ({ ...toExpectation(m.expectation), matchedFindingIndex: m.matched_finding_index }))
    : frozen.map((e) => ({ ...e, matchedFindingIndex: null }));
  return {
    caseId: row.caseId,
    caseName: row.caseName,
    position: row.position,
    status: row.status,
    ...(row.error ? { error: row.error } : {}),
    expectations,
    findings: row.findings ? z.array(EvalScoredFinding).parse(row.findings).map(scoredFromJson) : [],
    dropped: row.dropped ? z.array(EvalDroppedFinding).parse(row.dropped).map(droppedFromJson) : [],
    durationMs: row.durationMs,
    tokensIn: row.tokensIn,
    tokensOut: row.tokensOut,
    costUsd: row.costUsd,
  };
}

export function toFrozenCase(row: ResultRow): FrozenCase {
  return {
    caseId: row.caseId ?? '',
    caseName: row.caseName,
    position: row.position,
    input: inputFromJson(row.frozenInput),
    expectations: expectationsFromJson(row.frozenExpectations),
    fingerprint: row.caseFingerprint,
  };
}
