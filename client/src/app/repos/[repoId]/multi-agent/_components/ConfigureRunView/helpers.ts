/* Pure rules of the configure page (no React). */
import { formatSeconds, formatUsd, truncateTitle } from "@/lib/multi-agent";
import type { AgentEstimate, PrMeta } from "@devdigest/shared";

export interface PrOption {
  value: string;
  label: string;
}

/** "#N · title" per PR that has a row id, preceded by the placeholder option (UT2: title cut at 200). */
export function prOptions(pulls: ReadonlyArray<PrMeta> | undefined, placeholder: string): PrOption[] {
  const rows = (pulls ?? []).flatMap((p) =>
    p.id ? [{ value: p.id, label: `#${p.number} · ${truncateTitle(p.title)}` }] : [],
  );
  return [{ value: "", label: placeholder }, ...rows];
}

/** "8.2s · $0.06"; an unknown part reads as the no-estimate text, e.g. "8.2s · no estimate" (AC10). */
export function estimateText(estimate: AgentEstimate | null, noEstimate: string): string {
  const time = estimate?.avg_duration_ms;
  const cost = estimate?.avg_cost_usd;
  if (time == null && cost == null) return noEstimate;
  return `${time != null ? formatSeconds(time) : noEstimate} · ${cost != null ? formatUsd(cost) : noEstimate}`;
}

/** Texts of the total line; an unknown part reads as the no-estimate text (AC11, E2). */
export function totalParts(
  total: { timeMs: number | null; costUsd: number | null },
  noEstimate: string,
): { time: string; cost: string } {
  return {
    time: total.timeMs != null ? formatSeconds(total.timeMs) : noEstimate,
    cost: total.costUsd != null ? formatUsd(total.costUsd) : noEstimate,
  };
}

/** The run button is enabled only with a PR, at least one agent and no start in flight (AC2, AC36). */
export function canRun(input: { prId: string; count: number; pending: boolean }): boolean {
  return input.prId !== "" && input.count > 0 && !input.pending;
}
