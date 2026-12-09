import React from "react";
import { Icon, type IconName } from "@devdigest/ui";
import type { EvalCaseLastResult } from "@devdigest/shared";
import { formatEvalCost } from "@/lib/eval-format";
import type { EvalCaseModalLabels } from "../case-labels";
import { formatSeconds } from "./helpers";
import { s } from "./styles";

/** Icon, colour and panel tint per outcome — icon shape + text carry the meaning, colour reinforces it. */
const OUTCOME_VISUAL: Record<EvalCaseLastResult["status"], { icon: IconName; color: string; panel: React.CSSProperties }> = {
  passed: { icon: "CheckCircle", color: "var(--ok)", panel: s.lastRunPassed },
  failed: { icon: "XCircle", color: "var(--crit)", panel: s.lastRunFailed },
  errored: { icon: "AlertTriangle", color: "var(--warn)", panel: s.lastRunErrored },
};

type Props ={ result: EvalCaseLastResult | null | undefined; labels: EvalCaseModalLabels };

/** Last-run summary of a saved case: status, "expected N, got M", duration and cost (AC-53). */
export function LastRunArea({ result, labels }: Props) {
  if (!result) {
    return <div style={{ ...s.lastRun, ...s.muted }}>{labels.neverRun}</div>;
  }
  const visual = OUTCOME_VISUAL[result.status];
  const StatusIcon = Icon[visual.icon];
  const color = visual.color;
  const parts = [
    labels.expectedGot(result.expected_count, result.got_count),
    result.duration_ms == null ? null : labels.duration(formatSeconds(result.duration_ms)),
    formatEvalCost(result.cost_usd, result.cost_partial),
  ].filter((x): x is string => x !== null);
  return (
    <div style={{ ...s.lastRun, ...visual.panel }} data-testid="last-run" data-status={result.status}>
      <StatusIcon size={16} style={{ color }} aria-hidden />
      <span style={s.strong}>{labels.lastRun(labels.status[result.status].toLowerCase())}</span>
      <span style={s.muted}>· {parts.join(" · ")}</span>
    </div>
  );
}
