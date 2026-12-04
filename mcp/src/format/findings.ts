import type { ReviewRecord, RunSummary, Severity, Verdict } from '@devdigest/shared';

export type RunStatus = 'running' | 'done' | 'failed' | 'cancelled';

export interface FindingRow {
  id: string;
  severity: Severity;
  category: string;
  file: string;
  lines: string;
  title: string;
  rationale?: string;
  suggestion?: string | null;
}

export interface RunResult {
  run_id: string;
  agent_id: string | null;
  agent: string | null;
  status: RunStatus;
  ran_at: string | null;
  verdict?: Verdict | null;
  score?: number | null;
  summary?: string | null;
  counts?: Record<Severity, number>;
  total?: number;
  findings?: FindingRow[];
  next_offset?: number | null;
  dismissed?: number;
  error?: string;
  hint?: string;
  joined_existing_run?: true;
}

export interface RunResultOptions {
  minSeverity?: Severity;
  limit: number;
  offset: number;
  detail: boolean;
}

export const TITLE_MAX = 200;
export const TEXT_MAX = 1_200;
export const SUMMARY_MAX = 400;
export const ERROR_MAX = 300;

const RANK: Record<Severity, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function toStatus(raw: string | null): RunStatus {
  return raw === 'done' || raw === 'failed' || raw === 'cancelled' ? raw : 'running';
}

function lines(start: number, end: number): string {
  return start === end ? String(start) : `${start}-${end}`;
}

export const HINT_RUNNING = 'Still running. Next: call get_findings(repo, pr_number) again later.';
export const HINT_FAILED = 'Next: see the run log in the DevDigest UI; fix and retry run_agent_on_pr.';
export const HINT_CANCELLED = 'Next: call run_agent_on_pr again.';

/** Latest run per agent (newest `ran_at`); runs without an agent are skipped. */
export function selectLatestPerAgent(runs: RunSummary[], agentId?: string): RunSummary[] {
  const best = new Map<string, RunSummary>();
  for (const run of runs) {
    if (!run.agent_id) continue;
    if (agentId && run.agent_id !== agentId) continue;
    const cur = best.get(run.agent_id);
    // API order is newest first, so on equal timestamps the earlier row wins.
    if (!cur || (run.ran_at ?? '') > (cur.ran_at ?? '')) best.set(run.agent_id, run);
  }
  return [...best.values()];
}

export function toRunResult(run: RunSummary, review: ReviewRecord | undefined, opts: RunResultOptions): RunResult {
  const status = toStatus(run.status);
  const base: RunResult = {
    run_id: run.run_id,
    agent_id: run.agent_id,
    agent: run.agent_name,
    status,
    ran_at: run.ran_at,
  };
  if (status === 'running') return { ...base, hint: HINT_RUNNING };
  if (status === 'failed') {
    return { ...base, error: clip(run.error?.trim() || 'no error recorded', ERROR_MAX), hint: HINT_FAILED };
  }
  if (status === 'cancelled') return { ...base, hint: HINT_CANCELLED };

  const all = review?.findings ?? [];
  const live = all.filter((f) => !f.dismissed_at);
  const counts: Record<Severity, number> = { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 };
  for (const f of live) counts[f.severity] += 1;

  const maxRank = opts.minSeverity ? RANK[opts.minSeverity] : RANK.SUGGESTION;
  const kept = live
    .filter((f) => RANK[f.severity] <= maxRank)
    .sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.file.localeCompare(b.file) || a.start_line - b.start_line);
  const page = kept.slice(opts.offset, opts.offset + opts.limit);

  const findings: FindingRow[] = page.map((f) => {
    const row: FindingRow = {
      id: f.id,
      severity: f.severity,
      category: f.category,
      file: f.file,
      lines: lines(f.start_line, f.end_line),
      title: clip(f.title, TITLE_MAX),
    };
    if (opts.detail) {
      row.rationale = clip(f.rationale, TEXT_MAX);
      row.suggestion = f.suggestion == null ? null : clip(f.suggestion, TEXT_MAX);
    }
    return row;
  });

  const end = opts.offset + page.length;
  const result: RunResult = {
    ...base,
    verdict: review?.verdict ?? null,
    score: review?.score ?? run.score ?? null,
    summary: review?.summary == null ? null : clip(review.summary, SUMMARY_MAX),
    counts,
    total: kept.length,
    findings,
    next_offset: end < kept.length ? end : null,
  };
  const dismissed = all.length - live.length;
  if (dismissed > 0) result.dismissed = dismissed;
  if (!review) result.hint = 'No review record found for this run. Next: open the PR in the DevDigest UI.';
  return result;
}

/** Drill-down hint of run_agent_on_pr (§4.3): rationale lives behind get_findings(detail). */
export function drillDownHint(result: RunResult): string | undefined {
  if (result.status !== 'done') return undefined;
  if ((result.counts?.CRITICAL ?? 0) > 0) {
    return "Next: get_findings(repo, pr_number, min_severity:'CRITICAL', detail:true) for rationale and suggestions.";
  }
  if ((result.total ?? 0) > 0) return 'Next: get_findings(repo, pr_number, detail:true) for rationale and suggestions.';
  return undefined;
}
