import type { EvalCaseLink, FindingRecord } from "@devdigest/shared";

export type ActionState = "create" | "open" | "disabled:decide" | "disabled:no_agent";

/**
 * What the finding's eval action does: an existing linked case opens (AC-8); otherwise the finding must be
 * accepted or dismissed (AC-1, AC-2) and its review must still have an agent (AC-2).
 */
export function actionState(
  finding: Pick<FindingRecord, "accepted_at" | "dismissed_at">,
  agentId: string | null | undefined,
  link: EvalCaseLink | null | undefined,
): ActionState {
  if (link) return "open";
  if (!finding.accepted_at && !finding.dismissed_at) return "disabled:decide";
  if (!agentId) return "disabled:no_agent";
  return "create";
}
