/** Facts a brief can be built from (mirrors the contract `BriefFact`). */
export type BriefFactId =
  | 'pr_title'
  | 'pr_description'
  | 'intent'
  | 'blast_radius'
  | 'changed_files'
  | 'changed_line_ranges'
  | 'linked_issue'
  | 'project_context';

export type BriefTriggerId = 'user' | 'auto';

export type BriefFailureCode =
  | 'no_api_key'
  | 'provider_error'
  | 'timeout'
  | 'invalid_answer'
  | 'budget_exceeded';

export interface PullInfo {
  id: string;
  workspaceId: string;
  repoId: string;
  owner: string;
  name: string;
  number: number;
  title: string;
  body: string | null;
  headSha: string;
}

export interface IntentFact {
  summary: string;
  inScope: string[];
  outOfScope: string[];
  headSha: string | null;
  status: string;
}

export interface BlastFact {
  summary: string;
  degraded: boolean;
  reason: string | null;
  /** Files of the callers of changed symbols. */
  callerFiles: string[];
  /** Files of the changed symbols. */
  symbolFiles: string[];
  changedSymbolCount: number;
  callerCount: number;
}

export interface DiffFile {
  path: string;
  additions: number;
  deletions: number;
  role: string;
}

/** Inclusive new-side line range of one hunk. */
export interface LineRange {
  start: number;
  end: number;
}

export interface ContextDoc {
  path: string;
  text: string;
}

export interface LinkedIssue {
  ref: string;
  title: string;
  body: string;
}

export interface BriefRisk {
  kind: string;
  title: string;
  explanation: string;
  severity: 'high' | 'medium' | 'low';
  fileRefs: string[];
}

export interface BriefFocus {
  file: string;
  line: number;
  reason: string;
}

/** What the model answered (plain TS; parsed by the infrastructure schema). */
export interface BriefAnswerEntity {
  summary: string;
  risks: BriefRisk[];
  reviewFocus: BriefFocus[];
}

export interface BriefProvenanceEntity {
  headSha: string;
  trigger: BriefTriggerId;
  /** ISO timestamp. */
  generatedAt: string;
  provider: string;
  model: string;
  factsUsed: BriefFactId[];
  factsMissing: BriefFactId[];
  factsShortened: BriefFactId[];
  intentFromEarlierCommit: boolean;
  omittedFiles: number;
  removedItems: number;
}

export interface StoredBrief {
  summary: string;
  risks: BriefRisk[];
  reviewFocus: BriefFocus[];
  provenance: BriefProvenanceEntity;
}

export interface BriefFailureEntity {
  headSha: string;
  trigger: BriefTriggerId;
  reason: BriefFailureCode;
  /** ISO timestamp. */
  at: string;
}

/** The single stored document of a PR (`pr_brief.json`). */
export interface BriefRecord {
  brief: StoredBrief | null;
  /** The head an automatic run was started for (written before the model call). */
  autoAttemptedSha: string | null;
  lastFailure: BriefFailureEntity | null;
}

/** The workspace's Risk Brief model and whether its provider has an API key (presence only). */
export interface BriefModelStatus {
  provider: string;
  model: string;
  keyConfigured: boolean;
}

export interface BriefState {
  prId: string;
  headSha: string;
  record: BriefRecord | null;
  generating: { trigger: BriefTriggerId; headSha: string } | null;
  autoEligible: boolean;
  /** An API key is configured for the Risk Brief model's provider (fails closed). */
  modelKeyConfigured: boolean;
}

export interface BriefMessage {
  role: 'system' | 'user';
  content: string;
}

export interface GeneratorResult {
  answer: BriefAnswerEntity;
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  /** Model requests that were answered (1 or 2). */
  requests: number;
}

/** NFR7: one line per generation; never PR text or model output. */
export interface BriefRunLogLine {
  prId: string;
  prNumber: number;
  headSha: string;
  trigger: BriefTriggerId;
  provider: string | null;
  model: string | null;
  outcome: 'ok' | 'failed';
  reason?: BriefFailureCode;
  requests: number;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  durationMs: number;
  factsMissing: BriefFactId[];
  factsShortened: BriefFactId[];
  removedItems: number;
}
