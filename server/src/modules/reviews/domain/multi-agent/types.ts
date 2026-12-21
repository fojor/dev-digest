import type { Review, ReviewFinding } from '../types.js';

/** A multi-agent run: one PR reviewed by several agents at once. */
export interface MultiAgentRunRecord {
  id: string;
  workspaceId: string;
  prId: string;
  prNumber: number;
  prTitle: string;
  ranAt: Date;
  /** Set once every member run settled; null while running or after a crash. */
  completedAt: Date | null;
}

export type MemberStatus = 'running' | 'done' | 'failed' | 'cancelled';

/** One agent run of a multi-agent run, with its review and findings. */
export interface MultiAgentMemberRun {
  runId: string;
  agentId: string | null;
  /** Agent name as at run start. */
  agentName: string;
  agentDeleted: boolean;
  status: MemberStatus;
  error: string | null;
  durationMs: number | null;
  costUsd: number | null;
  findingsCount: number | null;
  score: number | null;
  review: Review | null;
  findings: ReviewFinding[];
}

/** Findings of different agent runs judged to be the same issue. */
export interface FindingGroup {
  findingIds: string[];
  runIds: string[];
}

export type Verdict = 'CRITICAL' | 'WARNING' | 'SUGGESTION' | 'did_not_flag' | 'failed' | 'cancelled' | 'running';

export interface IssueVerdict {
  runId: string;
  verdict: Verdict;
}

/** A group, or an ungrouped finding, as one row of the disagreement block. */
export interface Issue {
  key: string;
  file: string;
  line: number;
  title: string;
  severity: string;
  findingIds: string[];
  runIds: string[];
  conflict: boolean;
  verdicts: IssueVerdict[];
}

export interface RunTotals {
  totalDurationMs: number | null;
  totalCostUsd: number | null;
  costPartial: boolean;
}

/** One completed agent run used for estimates. */
export interface AgentRunSample {
  agentId: string;
  durationMs: number;
  costUsd: number | null;
}

export interface AgentEstimateValue {
  avgDurationMs: number | null;
  avgCostUsd: number | null;
  sampleSize: number;
}

/** Agent info the start use case hands to the repository. */
export interface MultiAgentStartAgent {
  id: string;
  name: string;
  provider: string | null;
  model: string | null;
}

export interface CreateMultiAgentRunInput {
  workspaceId: string;
  prId: string;
  agents: MultiAgentStartAgent[];
}

export type CreateMultiAgentRunResult =
  | { kind: 'active'; id: string }
  | { kind: 'created'; id: string; runs: { agentId: string; runId: string }[] };
