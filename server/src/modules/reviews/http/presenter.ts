import type {
  AgentEstimate,
  MultiAgentIssue,
  MultiAgentRunDetail,
  MultiAgentRunStarted,
  Severity,
  SmartDiffResponse,
} from '@devdigest/shared';
import type { SmartDiffView } from '../domain/smart-diff/types.js';
import type { AgentEstimateEntry, MultiAgentRunView, MultiAgentStarted } from '../application/multi-agent.js';
import { findingRowToDto } from '../application/helpers.js';

export function presentMultiAgentStarted(s: MultiAgentStarted): MultiAgentRunStarted {
  return { id: s.id, pr_id: s.prId, runs: s.runs };
}

export function presentAgentEstimates(list: AgentEstimateEntry[]): AgentEstimate[] {
  return list.map((e) => ({
    agent_id: e.agentId,
    avg_duration_ms: e.avgDurationMs,
    avg_cost_usd: e.avgCostUsd,
    sample_size: e.sampleSize,
  }));
}

/** Domain view of a multi-agent run → API contract (snake_case). */
export function presentMultiAgentRun(v: MultiAgentRunView): MultiAgentRunDetail {
  return {
    id: v.record.id,
    pr_id: v.record.prId,
    pr_number: v.record.prNumber,
    pr_title: v.record.prTitle,
    ran_at: v.record.ranAt.toISOString(),
    completed_at: v.record.completedAt ? v.record.completedAt.toISOString() : null,
    total_duration_ms: v.totals.totalDurationMs,
    total_cost_usd: v.totals.totalCostUsd,
    cost_partial: v.totals.costPartial,
    comparable: v.comparable,
    agents: v.members.map((m) => ({
      run_id: m.runId,
      agent_id: m.agentId,
      agent_name: m.agentName,
      agent_deleted: m.agentDeleted,
      status: m.status,
      error: m.error,
      score: m.score,
      summary: m.review?.summary ?? null,
      duration_ms: m.durationMs,
      cost_usd: m.costUsd,
      findings_count: m.findingsCount,
      findings: m.findings.map(findingRowToDto),
    })),
    issues: v.issues.map(
      (i): MultiAgentIssue => ({
        key: i.key,
        file: i.file,
        line: i.line,
        title: i.title,
        severity: i.severity as Severity,
        finding_ids: i.findingIds,
        run_ids: i.runIds,
        conflict: i.conflict,
        verdicts: i.verdicts.map((x) => ({ run_id: x.runId, verdict: x.verdict })),
      }),
    ),
  };
}

/** Domain view → API contract (snake_case). `pseudocode_summary` is omitted (nullish). */
export function presentSmartDiff(v: SmartDiffView): SmartDiffResponse {
  return {
    groups: v.groups.map((g) => ({
      role: g.role,
      files: g.files.map((f) => ({
        path: f.path,
        additions: f.additions,
        deletions: f.deletions,
        finding_lines: f.findingLines,
      })),
    })),
    split_suggestion: {
      too_big: v.split.tooBig,
      total_lines: v.split.totalLines,
      proposed_splits: v.split.proposedSplits,
    },
  };
}
