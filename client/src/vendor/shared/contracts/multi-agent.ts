import { z } from 'zod';
import { Severity } from './findings.js';
import { FindingRecord, ReviewRunTarget } from './review-api.js';

/**
 * Multi-agent review contracts (feature multi-agent-review). Distinct from the
 * placeholder shapes in observability.ts. The client imports this file
 * type-only, so the relative imports above are allowed by the runtime-import gate.
 */

/** Body of `POST /pulls/:id/multi-agent-runs`. */
export const MultiAgentRunRequest = z.object({
  agent_ids: z.array(z.string().uuid()).min(1).max(50),
});
export type MultiAgentRunRequest = z.infer<typeof MultiAgentRunRequest>;

export const MultiAgentRunStarted = z.object({
  id: z.string(),
  pr_id: z.string(),
  runs: z.array(ReviewRunTarget),
});
export type MultiAgentRunStarted = z.infer<typeof MultiAgentRunStarted>;

export const MultiAgentAgentStatus = z.enum(['running', 'done', 'failed', 'cancelled']);
export type MultiAgentAgentStatus = z.infer<typeof MultiAgentAgentStatus>;

export const MultiAgentAgentRun = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string(),
  agent_deleted: z.boolean(),
  status: MultiAgentAgentStatus,
  error: z.string().nullable(),
  score: z.number().int().nullable(),
  summary: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  findings_count: z.number().int().nullable(),
  findings: z.array(FindingRecord),
});
export type MultiAgentAgentRun = z.infer<typeof MultiAgentAgentRun>;

export const MultiAgentVerdict = z.union([
  Severity,
  z.enum(['did_not_flag', 'failed', 'cancelled', 'running']),
]);
export type MultiAgentVerdict = z.infer<typeof MultiAgentVerdict>;

export const MultiAgentIssue = z.object({
  key: z.string(),
  file: z.string(),
  line: z.number().int(),
  title: z.string(),
  severity: Severity,
  finding_ids: z.array(z.string()),
  run_ids: z.array(z.string()),
  conflict: z.boolean(),
  verdicts: z.array(z.object({ run_id: z.string(), verdict: MultiAgentVerdict })),
});
export type MultiAgentIssue = z.infer<typeof MultiAgentIssue>;

export const MultiAgentRunDetail = z.object({
  id: z.string(),
  pr_id: z.string(),
  pr_number: z.number().int(),
  pr_title: z.string(),
  ran_at: z.string(),
  completed_at: z.string().nullable(),
  total_duration_ms: z.number().int().nullable(),
  total_cost_usd: z.number().nullable(),
  cost_partial: z.boolean(),
  comparable: z.boolean(),
  agents: z.array(MultiAgentAgentRun),
  issues: z.array(MultiAgentIssue),
});
export type MultiAgentRunDetail = z.infer<typeof MultiAgentRunDetail>;

/** One entry of `GET /agent-estimates`; agents without a done run are absent. */
export const AgentEstimate = z.object({
  agent_id: z.string(),
  avg_duration_ms: z.number().int().nullable(),
  avg_cost_usd: z.number().nullable(),
  sample_size: z.number().int(),
});
export type AgentEstimate = z.infer<typeof AgentEstimate>;

/** SSE payload of `GET /multi-agent-runs/:id/events` (event `run_done`). */
export const MultiAgentRunDoneEvent = z.object({ run_id: z.string() });
export type MultiAgentRunDoneEvent = z.infer<typeof MultiAgentRunDoneEvent>;
