import { z } from 'zod';

/**
 * Export-to-CI (GitHub Actions) API contracts. Imports only `zod` so the
 * client can import it as a runtime value (scripts/check-contract-runtime-imports.mjs).
 */

export const CiTrigger = z.enum(['opened', 'synchronize', 'reopened']);
export type CiTrigger = z.infer<typeof CiTrigger>;

export const CiPostAs = z.enum(['github_review', 'pr_comment', 'none']);
export type CiPostAs = z.infer<typeof CiPostAs>;

export const CiInstallMethod = z.enum(['pr', 'zip']);
export type CiInstallMethod = z.infer<typeof CiInstallMethod>;

/** Stored + derived states (`outdated` is derived on read). */
export const CiInstallationState = z.enum([
  'pr_open',
  'pr_closed',
  'manual',
  'active',
  'outdated',
  'replaced',
]);
export type CiInstallationState = z.infer<typeof CiInstallationState>;

export const CiSecretStatus = z.enum(['set', 'not_set', 'unknown']);
export type CiSecretStatus = z.infer<typeof CiSecretStatus>;

export const CiInstallFailureReason = z.enum([
  'no_token',
  'workflow_permission',
  'contents_permission',
  'repo_unreachable',
  'rate_limited',
]);
export type CiInstallFailureReason = z.infer<typeof CiInstallFailureReason>;

export const CiRejectionReason = z.enum([
  'format',
  'too_large',
  'repository_mismatch',
  'pr_mismatch',
  'commit_mismatch',
  'agent_mismatch',
]);
export type CiRejectionReason = z.infer<typeof CiRejectionReason>;

const CiVerdict = z.enum(['APPROVE', 'REQUEST_CHANGES', 'COMMENT']);
const CiFailOnValue = z.enum(['never', 'critical', 'warning', 'any']);

/** Wizard choices stored with an installation (prefill for "Update CI config"). */
export const CiChoices = z.object({
  triggers: z.array(CiTrigger).min(1),
  post_as: CiPostAs,
  install_method: CiInstallMethod,
  workflow_override: z.string().nullable(),
});
export type CiChoices = z.infer<typeof CiChoices>;

export const CiRunView = z.object({
  id: z.string(),
  repo: z.string(),
  pr_number: z.number().int(),
  agent_id: z.string(),
  agent_name: z.string(),
  status: z.enum(['completed', 'failed', 'cancelled']),
  verdict: CiVerdict.nullable(),
  findings: z
    .object({
      total: z.number().int(),
      critical: z.number().int(),
      warning: z.number().int(),
      suggestion: z.number().int(),
    })
    .nullable(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullable(),
  ran_at: z.string(),
  job_url: z.string().nullable(),
});
export type CiRunView = z.infer<typeof CiRunView>;

export const CiInstallationView = z.object({
  id: z.string(),
  repo: z.string(),
  repo_id: z.string(),
  target: z.literal('gha'),
  state: CiInstallationState,
  exported_version: z.number().int(),
  current_version: z.number().int(),
  exported_fail_on: CiFailOnValue,
  replaced_by_agent_name: z.string().nullable(),
  pr_url: z.string().nullable(),
  last_run: z
    .object({
      status: z.enum(['completed', 'failed', 'cancelled']),
      verdict: CiVerdict.nullable(),
      ran_at: z.string(),
    })
    .nullable(),
  last_rejection: z.object({ reason: CiRejectionReason, at: z.string() }).nullable(),
  choices: CiChoices,
});
export type CiInstallationView = z.infer<typeof CiInstallationView>;

export const AgentCiView = z.object({
  agent: z.object({
    id: z.string(),
    name: z.string(),
    version: z.number().int(),
    ci_fail_on: CiFailOnValue,
  }),
  active_count: z.number().int(),
  installations: z.array(CiInstallationView),
  recent_runs: z.array(CiRunView),
});
export type AgentCiView = z.infer<typeof AgentCiView>;

export const CiTargetCheck = z.object({
  repo: z.object({
    id: z.string(),
    full_name: z.string(),
    default_branch: z.string(),
    visibility: z.enum(['public', 'private', 'internal', 'unknown']),
  }),
  model: z.object({
    provider: z.string(),
    model: z.string(),
    openrouter_id: z.string().nullable(),
  }),
  other_agent: z
    .object({ name: z.string(), source: z.enum(['installation', 'default_branch']) })
    .nullable(),
  secrets: z.object({ OPENROUTER_API_KEY: CiSecretStatus }),
  check_name: z.string(),
});
export type CiTargetCheck = z.infer<typeof CiTargetCheck>;

export const CiPreviewRequest = z.object({
  repo_id: z.string().min(1),
  triggers: z.array(CiTrigger).min(1),
  post_as: CiPostAs,
});
export type CiPreviewRequest = z.infer<typeof CiPreviewRequest>;

export const CiPreviewFile = z.object({
  path: z.string(),
  kind: z.enum(['manifest', 'skill', 'memory', 'runner', 'workflow']),
  editable: z.boolean(),
  /** null for the runner bundle (only version and size are shown). */
  contents: z.string().nullable(),
  size_bytes: z.number().int(),
  runner_version: z.string().nullable(),
});
export type CiPreviewFile = z.infer<typeof CiPreviewFile>;

export const CiPreview = z.object({ files: z.array(CiPreviewFile) });
export type CiPreview = z.infer<typeof CiPreview>;

/** Workflow text ceiling for the safety check (64 KB). */
export const CI_WORKFLOW_MAX_CHARS = 65_536;

export const CiWorkflowCheckRequest = z.object({
  workflow: z.string().max(CI_WORKFLOW_MAX_CHARS),
});
export type CiWorkflowCheckRequest = z.infer<typeof CiWorkflowCheckRequest>;

export const CiWorkflowRule = z.enum([
  'invalid_yaml',
  'forbidden_trigger',
  'permission_too_broad',
  'permissions_missing',
  'unpinned_action',
]);
export type CiWorkflowRule = z.infer<typeof CiWorkflowRule>;

const CiWorkflowIssue = z.object({ line: z.number().int(), rule: CiWorkflowRule });

export const CiWorkflowCheck = z.object({
  errors: z.array(CiWorkflowIssue),
  warnings: z.array(CiWorkflowIssue),
});
export type CiWorkflowCheck = z.infer<typeof CiWorkflowCheck>;

export const CiInstallRequest = z.object({
  repo_id: z.string().min(1),
  triggers: z.array(CiTrigger).min(1),
  post_as: CiPostAs,
  /** Sent only when the user edited the workflow. */
  workflow: z.string().max(CI_WORKFLOW_MAX_CHARS).optional(),
  confirm_replace: z.boolean(),
});
export type CiInstallRequest = z.infer<typeof CiInstallRequest>;

export const CiInstallResult = z.object({
  installation: CiInstallationView,
  pr_url: z.string(),
  pr_number: z.number().int(),
  updated_existing_pr: z.boolean(),
});
export type CiInstallResult = z.infer<typeof CiInstallResult>;

export const CiSyncRequest = z.object({ agent_id: z.string().optional() });
export type CiSyncRequest = z.infer<typeof CiSyncRequest>;

/**
 * Why the last sync of an installed repo failed (NFR12). `unreachable` = network, timeout or a
 * GitHub 5xx; `permission` = 401/403 (e.g. the token lacks Actions: Read); `not_found` = 404 (the
 * token has no access to the repo, or it was renamed); `no_token` = no GitHub token in Settings.
 */
export const CiSyncFailure = z.enum(['unreachable', 'rate_limited', 'permission', 'not_found', 'no_token']);
export type CiSyncFailure = z.infer<typeof CiSyncFailure>;

export const CiSyncResult = z.object({
  synced_at: z.string(),
  /** True when any installed repo failed to sync; `failure` says why (the most actionable reason). */
  unreachable: z.boolean(),
  failure: CiSyncFailure.nullable(),
  recorded: z.number().int(),
  rejected: z.number().int(),
});
export type CiSyncResult = z.infer<typeof CiSyncResult>;

export const CiRunsPage = z.object({
  items: z.array(CiRunView),
  next_cursor: z.string().nullable(),
  sync: z.object({ unreachable: z.boolean(), failure: CiSyncFailure.nullable(), up_to: z.string().nullable() }),
});
export type CiRunsPage = z.infer<typeof CiRunsPage>;
