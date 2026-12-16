import type { MultiAgentAgentStatus } from "@devdigest/shared";

/** Text/border colour of an agent run status (status is always ALSO shown as text, NFR5). */
export const STATUS_COLOR: Record<MultiAgentAgentStatus, string> = {
  running: "var(--accent)",
  done: "var(--ok)",
  failed: "var(--crit)",
  cancelled: "var(--text-muted)",
};

/** Delay of the elapsed-time tick while the run is in progress. */
export const TICK_MS = 1000;
