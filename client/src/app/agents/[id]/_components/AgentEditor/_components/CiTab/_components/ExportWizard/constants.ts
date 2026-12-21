import type { CiInstallFailureReason, CiInstallMethod, CiPostAs, CiTrigger, CiWorkflowRule } from "@devdigest/shared";

/** Wizard steps in order; `key` resolves under `exportWizard.steps.*`. */
export const STEPS = ["target", "preview", "configure", "install"] as const;
export type StepKey = (typeof STEPS)[number];
export const STEP_TARGET = 0;
export const STEP_PREVIEW = 1;
export const STEP_CONFIGURE = 2;
export const STEP_INSTALL = 3;

/** Implemented CI targets (AC2): GitHub Actions only. */
export const TARGETS = ["gha"] as const;

/** Pull-request trigger types, in display order (labels under `exportWizard.triggers.*`). */
export const TRIGGER_VALUES: readonly CiTrigger[] = ["opened", "synchronize", "reopened"];
export const DEFAULT_TRIGGERS: readonly CiTrigger[] = ["opened", "synchronize"];

/** "Post results as" options in display order; the first is the recommended default (AC8). */
export const POST_AS_OPTIONS: readonly { value: CiPostAs; labelKey: "githubReview" | "prComment" | "none" }[] = [
  { value: "github_review", labelKey: "githubReview" },
  { value: "pr_comment", labelKey: "prComment" },
  { value: "none", labelKey: "none" },
];
export const DEFAULT_POST_AS: CiPostAs = "github_review";
export const DEFAULT_INSTALL_METHOD: CiInstallMethod = "pr";

/** Debounce before an edited workflow is sent to the safety check (ms). */
export const WORKFLOW_CHECK_DEBOUNCE_MS = 400;

export const INSTALL_REASON_KEYS: Record<CiInstallFailureReason, string> = {
  no_token: "noToken",
  workflow_permission: "workflowPermission",
  contents_permission: "contentsPermission",
  repo_unreachable: "repoUnreachable",
  rate_limited: "rateLimited",
};

export const WORKFLOW_RULE_KEYS: Record<CiWorkflowRule, string> = {
  invalid_yaml: "invalidYaml",
  forbidden_trigger: "forbiddenTrigger",
  permission_too_broad: "permissionTooBroad",
  permissions_missing: "permissionsMissing",
  unpinned_action: "unpinnedAction",
};

export const SECRET_STATUS_KEYS = { set: "set", not_set: "notSet", unknown: "unknown" } as const;

export const OPENROUTER_KEY_NAME = "OPENROUTER_API_KEY";
export const GITHUB_TOKEN_NAME = "GITHUB_TOKEN";
