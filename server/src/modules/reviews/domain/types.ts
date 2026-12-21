import type { CiFailOn, ContextSkipReason, Finding, Provider, ReviewStrategy } from '@devdigest/shared';

/**
 * Domain types of the reviews module. Plain TS, no Drizzle: the field names and
 * types match the Drizzle rows (server/INSIGHTS.md "onion migration with shared
 * repos"), so ReviewRepository returns its rows through the port unchanged.
 * Each type carries only the fields the use cases read.
 */

/**
 * What a review run needs to know about an agent. The agents module's domain
 * `Agent` satisfies it structurally, so reviews never imports another module.
 */
export interface ReviewAgent {
  id: string;
  name: string;
  provider: Provider;
  model: string;
  systemPrompt: string;
  strategy: ReviewStrategy;
  ciFailOn: CiFailOn;
  repoIntel: boolean;
  version: number;
}

/** A skill as the review prompt needs it (linked, enabled, in link order). */
export interface PromptSkill {
  id: string;
  version: number;
  name: string;
  description: string;
  body: string;
}

/** The pull request a review runs against. */
export interface PullRequest {
  id: string;
  workspaceId: string;
  repoId: string;
  number: number;
  title: string;
  author: string;
  base: string;
  headSha: string;
  body: string | null;
}

/** Where a PR's repository lives on GitHub (enough to ask git for the diff). */
export interface RepoCoordinates {
  owner: string;
  name: string;
}

/** One persisted file patch of a PR (fallback diff source before a clone). */
export interface PrFilePatch {
  path: string;
  patch: string | null;
  additions: number;
  deletions: number;
}

/** One agent's persisted review of a PR. */
export interface Review {
  id: string;
  prId: string;
  agentId: string | null;
  runId: string | null;
  kind: 'summary' | 'review';
  verdict: string | null;
  summary: string | null;
  score: number | null;
  model: string | null;
  createdAt: Date;
  /** Run-time agent name snapshot (from the review's agent run); absent for legacy rows. */
  agentName?: string | null;
  /** True when the agent was deleted after the run. */
  agentDeleted?: boolean;
  /** Multi-agent run the review's agent run belongs to. */
  multiAgentRunId?: string | null;
}

/** A persisted finding of a review (with the accept/dismiss decision). */
export interface ReviewFinding {
  id: string;
  reviewId: string;
  file: string;
  startLine: number;
  endLine: number;
  severity: string;
  category: string;
  title: string;
  rationale: string;
  suggestion: string | null;
  confidence: number;
  kind: string;
  trifectaComponents: string[] | null;
  acceptedAt: Date | null;
  dismissedAt: Date | null;
  /** Intent-layer scope tag: 'in_scope' | 'out_of_scope' | null (untagged). */
  scope: string | null;
  /** Skill the finding is attributed to (null / absent = none). */
  skillId?: string | null;
}

/**
 * Everything the eval capture needs about one finding: the finding, its
 * review's agent, the PR and the PR's whole unified diff (a snapshot string).
 */
export interface FindingSource {
  finding: {
    id: string;
    file: string;
    startLine: number;
    endLine: number;
    title: string;
    severity: string;
    category: string;
    rationale: string;
    acceptedAt: Date | null;
    dismissedAt: Date | null;
    skillId: string | null;
  };
  review: { id: string; agentId: string | null };
  pull: { number: number; title: string; body: string | null; base: string; headSha: string };
  repo: { owner: string; name: string };
  diffRaw: string;
}

/** Fields of a new review row (the id and createdAt come from the store). */
export interface NewReview {
  workspaceId: string;
  prId: string;
  agentId: string | null;
  runId: string | null;
  kind: 'summary' | 'review';
  verdict: string | null;
  summary: string | null;
  score: number | null;
  model: string | null;
}

/** A new agent run, created in `running` state. */
export interface NewAgentRun {
  workspaceId: string;
  agentId: string | null;
  prId: string;
  provider: string | null;
  model: string | null;
  /** Agent name at run start (snapshot; survives rename and delete). */
  agentName: string;
  /** Set for a member of a multi-agent run. */
  multiAgentRunId?: string | null;
}

/** The final state of an agent run. */
export interface AgentRunCompletion {
  status: 'done' | 'failed' | 'cancelled';
  durationMs: number;
  tokensIn: number;
  tokensOut: number;
  /** USD cost; null = unknown. */
  costUsd: number | null;
  findingsCount: number;
  grounding: string;
  /** Review score (0-100); null on failed/cancelled runs. */
  score?: number | null;
  /** Findings that tripped the agent's gate; 0 on failed/cancelled runs. */
  blockers?: number | null;
  /** Failure reason (status='failed') / cancellation note. Null clears it. */
  error?: string | null;
}

/** An in-flight run of a PR, joined with its agent's name. */
export interface ActiveRun {
  run_id: string;
  agent_id: string | null;
  agent_name: string | null;
  ran_at: string | null;
}

/** One skill a run's prompt contained (persisted as a run_skills row). */
export interface RunSkillRecord {
  skillId: string;
  skillVersion: number;
  /** 0-based position in the prompt's Skills section. */
  position: number;
  /** Tokens of the skill's rendered block. */
  tokens: number;
}

/**
 * The PR intent a review run uses (reviews-owned copy of the shape the intent
 * module resolves; wired in platform/container.ts, never imported across modules).
 */
export interface ReviewIntent {
  summary: string;
  inScope: string[];
  outOfScope: string[];
  confidence: 'high' | 'medium' | 'low';
  missingContext: string[];
  filterEnabled: boolean;
  sourcesSummary: string;
  outcome: 'reused' | 'classified';
}

/** A finding to persist, with the skill it is attributed to (null = none). */
export type AttributedFinding = Finding & { skillId?: string | null };

/** A project-context document read for a run (agent's own or inherited from a skill). */
export interface RunContextDoc {
  path: string;
  text: string;
  origin: 'agent' | 'skill';
  skillName: string | null;
}

/** An attached document that was not read, with the reason code. */
export interface RunContextSkip {
  path: string;
  reason: ContextSkipReason;
  origin: 'agent' | 'skill';
  skillName: string | null;
}
