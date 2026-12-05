import type { BriefFact, RiskSeverity } from "@devdigest/shared";
import type { IconName } from "@devdigest/ui";

/** Values mirrored locally (runtime imports from @devdigest/shared break the dev build). */
export const SEVERITY_STYLE: Record<RiskSeverity, { color: string; icon: IconName }> = {
  high: { color: "var(--crit)", icon: "AlertTriangle" },
  medium: { color: "var(--warn)", icon: "AlertTriangle" },
  low: { color: "var(--info)", icon: "Info" },
};

/** Failure reason codes that have a `brief.errors.*` message (`rate_limited` is client-only, from HTTP 429). */
export const KNOWN_FAILURE_REASONS: readonly string[] = [
  "no_api_key",
  "provider_error",
  "timeout",
  "invalid_answer",
  "budget_exceeded",
  "rate_limited",
];

/** Facts named in the "Generated without" line (the Based on line names every missing fact). */
export const CORE_FACTS: readonly BriefFact[] = ["intent", "blast_radius"];

/** Unknown failure codes fall back to this `brief.errors.*` key. */
export const FALLBACK_FAILURE_REASON = "unknown";
