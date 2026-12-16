/* Pure rules of the "WHERE AGENTS DISAGREE" block (no React). */
import type { MultiAgentAgentRun, MultiAgentIssue, MultiAgentVerdict } from "@devdigest/shared";

/** "Show only conflicts" keeps the issues with a conflict (AC25). */
export function visibleIssues(issues: ReadonlyArray<MultiAgentIssue>, onlyConflicts: boolean): MultiAgentIssue[] {
  return onlyConflicts ? issues.filter((i) => i.conflict) : [...issues];
}

/** Message key (under `multiAgent`) of a verdict's text (AC24). */
export function verdictKey(verdict: MultiAgentVerdict): string {
  switch (verdict) {
    case "did_not_flag":
      return "disagree.didNotFlag";
    case "failed":
      return "disagree.failed";
    case "cancelled":
      return "disagree.cancelled";
    case "running":
      return "disagree.running";
    default:
      return `severity.${verdict}`;
  }
}

/** Colour of the decorative dot before a verdict; the text always carries the meaning (NFR5). */
export function verdictColor(verdict: MultiAgentVerdict): string {
  switch (verdict) {
    case "CRITICAL":
      return "var(--crit)";
    case "WARNING":
      return "var(--warn)";
    case "SUGGESTION":
      return "var(--accent)";
    default:
      return "var(--text-muted)";
  }
}

/** One cell per agent run of THIS multi-agent run, in run order (AC24, E18). */
export function verdictCells(
  issue: MultiAgentIssue,
  agents: ReadonlyArray<MultiAgentAgentRun>,
): Array<{ run: MultiAgentAgentRun; verdict: MultiAgentVerdict }> {
  return agents.map((run) => ({
    run,
    verdict: issue.verdicts.find((v) => v.run_id === run.run_id)?.verdict ?? "did_not_flag",
  }));
}
