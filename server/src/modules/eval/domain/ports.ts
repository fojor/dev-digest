import type { LLMProvider, Provider, ReviewStrategy, UnifiedDiff } from '@devdigest/shared';
import type {
  CaseResult,
  CaseStatus,
  DroppedFinding,
  EvalCase,
  EvalCaseInputSnapshot,
  EvalRun,
  Expectation,
  FrozenCase,
  GroundedFinding,
  OwnerRef,
  RunConfig,
  RunMetrics,
  RunScope,
  RunStatus,
} from './types.js';

// ---------- Persistence ----------

export interface NewEvalCase {
  workspaceId: string;
  owner: OwnerRef;
  name: string;
  status: CaseStatus;
  input: EvalCaseInputSnapshot;
  expectations: Expectation[];
  notes?: string;
  sourceFindingId?: string;
}

export interface EvalCasePatch {
  name?: string;
  expectations?: Expectation[];
  notes?: string;
  status?: CaseStatus;
}

/** Latest result of a case from a completed run (any scope) — AC-9, AC-53. */
export interface CaseLastResult {
  runId: string;
  status: 'passed' | 'failed' | 'errored';
  expectedCount: number;
  gotCount: number;
  durationMs: number | null;
  costUsd: number | null;
  costPartial: boolean;
}

export interface EvalCasesRepository {
  /** `{ conflict }` carries the existing case id when the finding already has a case. */
  create(input: NewEvalCase): Promise<{ case: EvalCase } | { conflict: string }>;
  getById(workspaceId: string, id: string): Promise<EvalCase | undefined>;
  listByOwner(workspaceId: string, owner: OwnerRef): Promise<EvalCase[]>;
  update(workspaceId: string, id: string, patch: EvalCasePatch): Promise<EvalCase | undefined>;
  /** False when no such case exists in the workspace. Past run results are untouched. */
  delete(workspaceId: string, id: string): Promise<boolean>;
  linksForFindings(
    workspaceId: string,
    findingIds: string[],
  ): Promise<{ findingId: string; caseId: string; owner: OwnerRef }[]>;
  lastResults(caseIds: string[]): Promise<Map<string, CaseLastResult>>;
  /** Ids of the owners of the given kind that have at least one case (dashboard cards, AC-42/AC-80). */
  ownersWithCases(workspaceId: string, kind: OwnerRef['kind']): Promise<string[]>;
}

export interface NewFrozenRun {
  workspaceId: string;
  owner: OwnerRef;
  scope: RunScope;
  caseId: string | null;
  datasetVersion: string;
  config: RunConfig;
  configVersion: number;
}

export interface EvalRunsRepository {
  /**
   * One transaction: the `queued` run row plus one `pending` result row per frozen case.
   * A unique violation of the active-run indexes becomes `{ conflict: activeRunId }`.
   */
  createFrozenRun(
    run: NewFrozenRun,
    cases: FrozenCase[],
  ): Promise<{ run: EvalRun } | { conflict: string }>;
  getById(workspaceId: string, id: string): Promise<EvalRun | undefined>;
  /** Heavy frozen inputs are NOT included. */
  listByOwner(workspaceId: string, owner: OwnerRef, since?: Date, limit?: number): Promise<EvalRun[]>;
  listRecent(workspaceId: string, limit: number): Promise<EvalRun[]>;
  results(runId: string): Promise<CaseResult[]>;
  /** Frozen cases (with inputs) of a run, in position order — read by the executor. */
  frozenCases(runId: string): Promise<FrozenCase[]>;
  activeFullRunId(owner: OwnerRef): Promise<string | undefined>;

  // Executor writes: each is an UPDATE ... WHERE id and returns "a row changed" (C14).
  markRunning(runId: string): Promise<boolean>;
  saveCaseResult(runId: string, result: CaseResult, done: number): Promise<boolean>;
  complete(
    runId: string,
    status: Extract<RunStatus, 'completed' | 'failed'>,
    metrics: RunMetrics,
    cost: { costUsd: number | null; partial: boolean },
    error?: string,
  ): Promise<boolean>;
  fail(runId: string, error: string): Promise<boolean>;
  /** Marks every queued/running run `failed` with error `interrupted`; returns the count. */
  reapInterrupted(): Promise<number>;
}

export interface SkillEvalSettingsRepository {
  getHostAgentId(skillId: string): Promise<string | null>;
  setHostAgentId(skillId: string, hostAgentId: string | null): Promise<void>;
}

// ---------- Reads from other modules (wired in the container) ----------

export interface FindingSource {
  findingId: string;
  reviewId: string;
  agentId: string | null;
  skillId: string | null;
  decision: 'accepted' | 'dismissed' | null;
  decidedAt: Date | null;
  file: string;
  startLine: number;
  endLine: number;
  title: string;
  severity: string;
  category: string;
  rationale: string;
  evidenceFiles: string[];
  pr: {
    repo: string;
    number: number;
    title: string;
    body?: string;
    base: string;
    headSha: string;
  };
  /** The PR's whole unified diff text; empty when none could be loaded. */
  diff: string;
}

export interface FindingSourceReader {
  /** Undefined when the finding is not in the workspace. */
  load(workspaceId: string, findingId: string): Promise<FindingSource | undefined>;
}

export interface AgentConfigSource {
  id: string;
  name: string;
  version: number;
  enabled: boolean;
  provider: Provider;
  model: string;
  strategy: ReviewStrategy;
  systemPrompt: string;
  /** Enabled skills in prompt order. */
  skills: { id: string; name: string; version: number; body: string }[];
  /** Note of the current agent version (e.g. "Promoted from v3"), null when none (AC-73). */
  versionNote?: string | null;
}

export interface AgentConfigReader {
  get(workspaceId: string, agentId: string): Promise<AgentConfigSource | undefined>;
  listEnabled(workspaceId: string): Promise<AgentConfigSource[]>;
  /** Every agent of the workspace, disabled ones included (run-all reports them as skipped). */
  listAll(workspaceId: string): Promise<AgentConfigSource[]>;
  /** Agents (name order) that link the skill, enabled on the link or not. */
  listHostingSkill(workspaceId: string, skillId: string): Promise<AgentConfigSource[]>;
  /** Names of agents / ids that still exist — used by the promote preview. */
  exists(workspaceId: string, agentId: string): Promise<boolean>;
}

export interface SkillSource {
  id: string;
  name: string;
  version: number;
  body: string;
}

export interface SkillReader {
  get(workspaceId: string, skillId: string): Promise<SkillSource | undefined>;
}

export interface PromoteInput {
  provider: Provider;
  model: string;
  systemPrompt: string;
  strategy: ReviewStrategy;
  /** Skill ids to keep linked (those of the run that still exist), in run order. */
  skillIds: string[];
}

export interface AgentPromoter {
  promote(
    workspaceId: string,
    agentId: string,
    target: PromoteInput,
    note: string,
  ): Promise<{ newVersion: number }>;
}

export interface SkillRestorer {
  restoreVersion(workspaceId: string, skillId: string, version: number): Promise<{ newVersion: number }>;
}

// ---------- Engine and helpers ----------

export interface EvalEngineInput {
  systemPrompt: string;
  model: string;
  strategy: ReviewStrategy;
  /** Rendered skill blocks, in prompt order. */
  skills: string[];
  diff: UnifiedDiff;
  prDescription?: string;
  task: string;
  llm: LLMProvider;
  sessionId: string;
}

export interface EvalEngineOutput {
  findings: GroundedFinding[];
  dropped: DroppedFinding[];
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
}

export interface EvalEngine {
  review(input: EvalEngineInput): Promise<EvalEngineOutput>;
}

export interface LlmResolver {
  /** Throws when no key is configured for the provider. */
  resolve(provider: Provider): Promise<LLMProvider>;
}

export interface DiffParser {
  parse(rawDiff: string): UnifiedDiff;
}

export interface Hasher {
  /** Hex digest (sha256) of the text. */
  hash(text: string): string;
}

export interface Clock {
  now(): Date;
}
