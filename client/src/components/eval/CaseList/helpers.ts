import type { IconName } from "@devdigest/ui";
import type { CaseRowState } from "../EvalCaseModal/helpers";

/** Icon and colour token of a case row state (icon + text, never colour alone). */
export const ROW_STATE_VISUAL: Record<CaseRowState, { icon: IconName; color: string }> = {
  passed: { icon: "CheckCircle", color: "var(--ok)" },
  failed: { icon: "XCircle", color: "var(--crit)" },
  errored: { icon: "AlertTriangle", color: "var(--warn, #f59e0b)" },
  never_run: { icon: "Dot", color: "var(--text-muted)" },
  draft: { icon: "Dot", color: "var(--text-muted)" },
};

export { caseRowState, firstMustFindChip } from "../EvalCaseModal/helpers";
