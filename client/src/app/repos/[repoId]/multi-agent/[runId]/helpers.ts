/* Pure rules of the results page (no React). */
import type {
  FindingRecord,
  MultiAgentAgentRun,
  MultiAgentAgentStatus,
  MultiAgentIssue,
  MultiAgentRunDetail,
} from "@devdigest/shared";

export type ViewMode = "columns" | "tabs";

/** `?view=` → mode; columns by default. */
export function parseView(raw: string | null): ViewMode {
  return raw === "tabs" ? "tabs" : "columns";
}

/** `?tab=` → a known tab key (`all` or an agent run id); `all` by default. */
export function parseTab(raw: string | null, agents: ReadonlyArray<MultiAgentAgentRun>): string {
  return raw && agents.some((a) => a.run_id === raw) ? raw : "all";
}

/** Message key (under `multiAgent.results`) of an agent run status. */
export function statusKey(status: MultiAgentAgentStatus): `status.${MultiAgentAgentStatus}` {
  return `status.${status}`;
}

/** Agent name as at run start, with the "(deleted)" text after a deleted agent (AC35). */
export function agentLabel(name: string, deleted: boolean, deletedSuffix: string): string {
  return deleted ? `${name} ${deletedSuffix}` : name;
}

/** Names of the OTHER agents that flagged the same issue as `findingId` (AC23). */
export function alsoFoundBy(detail: MultiAgentRunDetail, findingId: string, deletedSuffix: string): string[] {
  const issue = detail.issues.find((i) => i.finding_ids.includes(findingId));
  if (!issue) return [];
  const own = detail.agents.find((a) => a.findings.some((f) => f.id === findingId));
  return detail.agents
    .filter((a) => a.run_id !== own?.run_id && issue.run_ids.includes(a.run_id))
    .map((a) => agentLabel(a.agent_name, a.agent_deleted, deletedSuffix));
}

/** Milliseconds shown as the run's total time: measured, else elapsed while running, else unknown (AC30, §3). */
export function headerTime(detail: MultiAgentRunDetail, now: number): number | null {
  if (detail.total_duration_ms != null) return detail.total_duration_ms;
  if (detail.agents.some((a) => a.status === "running")) {
    return Math.max(0, now - new Date(detail.ran_at).getTime());
  }
  return null;
}

export interface IssueOriginal {
  run: MultiAgentAgentRun;
  finding: FindingRecord;
}
export interface IssueEntry {
  issue: MultiAgentIssue;
  originals: IssueOriginal[];
}

/** One entry per issue for the "All findings" tab: the agents that flagged it, each with its unchanged original (AC21, AC33). */
export function issueEntries(detail: MultiAgentRunDetail): IssueEntry[] {
  return detail.issues.map((issue) => ({
    issue,
    originals: detail.agents.flatMap((run) =>
      run.findings.filter((f) => issue.finding_ids.includes(f.id)).map((finding) => ({ run, finding })),
    ),
  }));
}
