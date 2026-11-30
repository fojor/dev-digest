import type { SmartDiffRole } from "@devdigest/shared";
import type { Severity } from "@devdigest/ui";

/** i18n key (under `prReview.smartDiff`) of each role's group label. */
export const ROLE_LABEL_KEY: Record<
  SmartDiffRole,
  "coreLabel" | "testsLabel" | "wiringLabel" | "docsLabel" | "boilerplateLabel"
> = {
  core: "coreLabel",
  tests: "testsLabel",
  wiring: "wiringLabel",
  docs: "docsLabel",
  boilerplate: "boilerplateLabel",
};

/** Marker colour of each role's group header; every role gets a distinct colour. */
export const ROLE_COLOR: Record<SmartDiffRole, string> = {
  core: "var(--accent)",
  tests: "var(--ok)",
  wiring: "var(--warn)",
  // No violet token in the vendored theme (--sugg equals --accent), so the
  // literal violet the vendored UI itself uses (Avatar, RepoSwitcher).
  docs: "#8b5cf6",
  boilerplate: "var(--text-muted)",
};

/** Groups whose files start collapsed (low-signal for a reviewer). */
export const COLLAPSED_ROLES: ReadonlySet<SmartDiffRole> = new Set<SmartDiffRole>(["docs", "boilerplate"]);

/** File order of the Files changed tab: role groups or GitHub's own order. */
export type DiffOrder = "grouped" | "original";

/** Order of the per-severity counters in a group header (strongest first). */
export const SEVERITY_ORDER: readonly Severity[] = ["CRITICAL", "WARNING", "SUGGESTION", "INFO"];

/** Role of a file the smart-diff response doesn't know about (stale query). */
export const UNGROUPED_FALLBACK_ROLE: SmartDiffRole = "core";
