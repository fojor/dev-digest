/** Constants for the DiffViewer. */
import type { Severity } from "@devdigest/ui";

/** Files with this many or fewer changed lines start expanded. */
export const AUTO_EXPAND_MAX_LINES = 200;

/** How long the focused line stays highlighted after a deep link lands on it. */
export const FOCUS_HIGHLIGHT_MS = 3000;

/** Matches a unified-diff hunk header, e.g. `@@ -1,2 +1,3 @@`. */
export const HUNK_HEADER_RE = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** Severity ordering for picking the strongest finding (higher = worse). */
export const SEVERITY_RANK: Record<Severity, number> = {
  CRITICAL: 3,
  WARNING: 2,
  SUGGESTION: 1,
  INFO: 0,
};
