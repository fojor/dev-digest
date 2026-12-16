/** Constants for the Run Trace + Live Log drawer (A5). */

/** Drawer width (px). */
export const DRAWER_WIDTH = 720;

/** Live-log stream viewport height (px). */
export const LOG_HEIGHT = 420;

/** Tab keys (Trace / Live log). */
export const TABS = ["trace", "log"] as const;
export type TraceTab = (typeof TABS)[number];

/** Prompt-assembly block accent colours (by leg). */
export const PROMPT_COLORS = {
  system: "var(--text-muted)",
  skills: "var(--accent)",
  memory: "var(--warn)",
  repoMap: "var(--accent)",
  specs: "var(--accent)",
  callers: "var(--warn)",
  user: "var(--ok)",
} as const;

/** Skip reasons the server can record for a project-context document. Each has a
 *  `runs.trace.skipReasons.<reason>` message; an unknown code falls back to `unknown`. */
export const SKIP_REASONS = [
  "not_found",
  "outside_roots",
  "not_text",
  "not_regular_file",
  "too_large",
  "invalid_path",
  "head_unavailable",
] as const;
