import type { Provider, ReviewStrategy } from '@devdigest/shared';

export type OwnerKind = 'agent' | 'skill';

export interface OwnerRef {
  kind: OwnerKind;
  id: string;
}

export type CaseStatus = 'draft' | 'confirmed';
export type RunScope = 'full' | 'single_case';
export type RunStatus = 'queued' | 'running' | 'completed' | 'failed';
/** `pending` only exists on a frozen result row before the executor reached it. */
export type CaseResultStatus = 'pending' | 'passed' | 'failed' | 'errored';
export type FindingClass = 'tp' | 'duplicate' | 'fp_must_not_flag' | 'fp_unlabelled';
export type ExpectationKind = 'must_find' | 'must_not_flag';

/** Descriptive labels (severity, category, title, note) are never scored. */
export interface Expectation {
  kind: ExpectationKind;
  file: string;
  startLine: number;
  endLine: number;
  severity?: string;
  category?: string;
  title?: string;
  note?: string;
}

export interface CaseMeta {
  repo: string;
  prNumber: number;
  title: string;
  body?: string;
  base: string;
  headSha: string;
  sourceReviewId?: string;
  sourceFindingId?: string;
}

/** Immutable input snapshot of a case: the frozen diff and the PR facts around it. */
export interface EvalCaseInputSnapshot {
  diff: string;
  files: string[];
  meta: CaseMeta;
}

export interface EvalCase {
  id: string;
  workspaceId: string;
  owner: OwnerRef;
  name: string;
  status: CaseStatus;
  input: EvalCaseInputSnapshot;
  expectations: Expectation[];
  notes?: string;
  sourceFindingId?: string;
  createdAt: Date;
  updatedAt: Date;
}

/** A case copied into a run at start time. */
export interface FrozenCase {
  caseId: string;
  caseName: string;
  position: number;
  input: EvalCaseInputSnapshot;
  expectations: Expectation[];
  fingerprint: string;
}

export interface GroundedFinding {
  file: string;
  startLine: number;
  endLine: number;
  title: string;
  severity: string;
  category: string;
  rationale: string;
}

export interface ScoredFinding extends GroundedFinding {
  classification: FindingClass;
}

export interface DroppedFinding {
  finding: Pick<GroundedFinding, 'file' | 'startLine' | 'endLine' | 'title'>;
  reason: string;
}

/** A frozen expectation with the index (into the case's grounded findings) that satisfied it. */
export interface ExpectationMatch extends Expectation {
  matchedFindingIndex: number | null;
}

export interface CaseResult {
  caseId: string | null;
  caseName: string;
  position: number;
  status: CaseResultStatus;
  error?: string;
  expectations: ExpectationMatch[];
  findings: ScoredFinding[];
  dropped: DroppedFinding[];
  durationMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  /** null = the provider reported no price for this case. */
  costUsd: number | null;
}

export interface RunMetrics {
  recall: number | null;
  precision: number | null;
  groundingPassRate: number | null;
  invalidCitations: number;
  casesPassed: number;
  casesTotal: number;
  casesErrored: number;
  tp: number;
  fpMustNotFlag: number;
  fpUnlabelled: number;
  duplicates: number;
}

export interface RunCost {
  costUsd: number | null;
  /** True when at least one case cost is unknown: `costUsd` is then a lower bound. */
  partial: boolean;
}

export interface AgentRunConfig {
  kind: 'agent';
  agentVersion: number;
  fingerprint: string;
  provider: Provider;
  model: string;
  strategy: ReviewStrategy;
  systemPrompt: string;
  /** `body` is the frozen skill text the executor renders (AC-16, AC-17); never shown by the API. */
  skills: { id: string; name: string; version: number; body?: string }[];
}

export interface HostAgentConfig {
  id: string;
  name: string;
  version: number;
  provider: Provider;
  model: string;
  strategy: ReviewStrategy;
  systemPrompt: string;
}

export interface SkillRunConfig {
  kind: 'skill';
  skillId: string;
  skillVersion: number;
  skillBody: string;
  /** Display name used to render the skill block; falls back to `skillId`. */
  skillName?: string;
  fingerprint: string;
  hostAgent: HostAgentConfig;
}

export type RunConfig = AgentRunConfig | SkillRunConfig;

export interface EvalRun {
  id: string;
  workspaceId: string;
  owner: OwnerRef;
  /** Display names filled by the repository read (owner / single case / version note). */
  ownerName?: string;
  caseName?: string;
  configNote?: string | null;
  scope: RunScope;
  caseId: string | null;
  status: RunStatus;
  error?: string;
  startedAt: Date;
  finishedAt?: Date;
  durationMs: number | null;
  progress: { done: number; total: number };
  datasetVersion: string;
  caseCount: number;
  config: RunConfig;
  metrics: RunMetrics | null;
  costUsd: number | null;
  costPartial: boolean;
  trials: 1;
}

/** The slice of a run the trend / regression / comparison policies read. */
export interface RunRecord {
  id: string;
  scope: RunScope;
  status: RunStatus;
  startedAt: Date;
  datasetVersion: string;
  caseCount: number;
  model: string;
  configVersion: number;
  fingerprint: string;
  costUsd: number | null;
  costPartial: boolean;
  trials: number;
  metrics: RunMetrics | null;
}

export type ScoredMetric = 'recall' | 'precision' | 'groundingPassRate';

export interface TrendPoint {
  runId: string;
  startedAt: Date;
  recall: number | null;
  precision: number | null;
  groundingPassRate: number | null;
  model: string;
  configVersion: number;
  fingerprint: string;
  datasetVersion: string;
  caseCount: number;
  costUsd: number | null;
  costPartial: boolean;
  trials: number;
  datasetChangedFromPrevious: boolean;
}

export interface MetricChange {
  metric: ScoredMetric;
  /** Signed change in percentage points (head - base). */
  deltaPoints: number;
}

export interface Regression {
  baseRunId: string;
  headRunId: string;
  newlyFailingCases: number;
  regressed: MetricChange[];
  improved: MetricChange[];
}

export type ComparisonCaseStatus = 'passed' | 'failed' | 'errored';

export interface CaseStatusPair {
  caseId: string;
  caseName: string;
  base: ComparisonCaseStatus | null;
  head: ComparisonCaseStatus | null;
}

export interface ComparableRun {
  id: string;
  owner: OwnerRef;
  scope: RunScope;
  status: RunStatus;
  startedAt: Date;
  datasetVersion: string;
  metrics: RunMetrics | null;
  costUsd: number | null;
  config: RunConfig;
}

export interface ConfigDiff {
  systemPromptChanged: boolean;
  modelChanged: boolean;
  providerChanged: boolean;
  strategyChanged: boolean;
  skillsAdded: { id: string; name: string }[];
  skillsRemoved: { id: string; name: string }[];
  skillsVersionChanged: { id: string; name: string; from: number; to: number }[];
}

export interface MetricDeltas {
  recall: number | null;
  precision: number | null;
  groundingPassRate: number | null;
  invalidCitations: number | null;
  casesPassed: number | null;
  costUsd: number | null;
}

export interface Comparison {
  baseRunId: string;
  headRunId: string;
  sameDataset: boolean;
  datasetDiff: { added: number; removed: number; changed: number };
  metricDeltas: MetricDeltas;
  configDiff: ConfigDiff;
  /** Only filled when `sameDataset`. */
  caseChanges: CaseStatusPair[];
}
