import { z } from 'zod';

/**
 * Eval pipeline contracts (docs/features/eval-pipeline/spec.md).
 *
 * This file imports nothing but `zod`: the client imports `EvalExpectations`
 * from it as a runtime value for live validation, and a barrel import would
 * break the Next dev build (scripts/check-contract-runtime-imports.mjs).
 * All transport fields are snake_case.
 */

// ---- Enums ----
export const EvalOwnerKind = z.enum(['agent', 'skill']);
export type EvalOwnerKind = z.infer<typeof EvalOwnerKind>;

export const EvalCaseStatus = z.enum(['draft', 'confirmed']);
export type EvalCaseStatus = z.infer<typeof EvalCaseStatus>;

export const EvalRunScope = z.enum(['full', 'single_case']);
export type EvalRunScope = z.infer<typeof EvalRunScope>;

export const EvalRunStatus = z.enum(['queued', 'running', 'completed', 'failed']);
export type EvalRunStatus = z.infer<typeof EvalRunStatus>;

export const EvalCaseResultStatus = z.enum(['passed', 'failed', 'errored']);
export type EvalCaseResultStatus = z.infer<typeof EvalCaseResultStatus>;

export const EvalFindingClass = z.enum(['tp', 'duplicate', 'fp_must_not_flag', 'fp_unlabelled']);
export type EvalFindingClass = z.infer<typeof EvalFindingClass>;

export const EvalMetricName = z.enum(['recall', 'precision', 'grounding_pass_rate']);
export type EvalMetricName = z.infer<typeof EvalMetricName>;

// ---- Expectations ----
export const EVAL_MAX_EXPECTATIONS = 20;
export const EVAL_MAX_DIFF_BYTES = 200 * 1024;

export const EvalExpectation = z
  .object({
    kind: z.enum(['must_find', 'must_not_flag']),
    file: z.string().min(1),
    start_line: z.number().int().min(1),
    end_line: z.number().int().min(1),
    severity: z.string().nullish(),
    category: z.string().nullish(),
    title: z.string().nullish(),
    note: z.string().nullish(),
  })
  .refine((e) => e.start_line <= e.end_line, {
    message: 'start_line must be <= end_line',
    path: ['end_line'],
  });
export type EvalExpectation = z.infer<typeof EvalExpectation>;

export const EvalExpectations = z.array(EvalExpectation).min(1).max(EVAL_MAX_EXPECTATIONS);
export type EvalExpectations = z.infer<typeof EvalExpectations>;

// ---- Case input / case ----
export const EvalCaseMeta = z.object({
  repo: z.string(),
  pr_number: z.number().int(),
  title: z.string(),
  body: z.string().nullish(),
  base: z.string(),
  head_sha: z.string(),
  source_review_id: z.string().nullish(),
  source_finding_id: z.string().nullish(),
});
export type EvalCaseMeta = z.infer<typeof EvalCaseMeta>;

export const EvalCaseInput = z.object({
  diff: z.string().max(EVAL_MAX_DIFF_BYTES),
  files: z.array(z.string()),
  meta: EvalCaseMeta,
});
export type EvalCaseInput = z.infer<typeof EvalCaseInput>;

export const EvalCaseLastResult = z.object({
  run_id: z.string(),
  status: EvalCaseResultStatus,
  expected_count: z.number().int(),
  got_count: z.number().int(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  cost_partial: z.boolean(),
});
export type EvalCaseLastResult = z.infer<typeof EvalCaseLastResult>;

export const EvalCase = z.object({
  id: z.string(),
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
  name: z.string(),
  status: EvalCaseStatus,
  input: EvalCaseInput,
  expectations: EvalExpectations,
  notes: z.string().nullish(),
  source_finding_id: z.string().nullish(),
  created_at: z.string(),
  updated_at: z.string(),
  last_result: EvalCaseLastResult.nullish(),
});
export type EvalCase = z.infer<typeof EvalCase>;

export const EvalCaseDraftWarning = z.enum(['diff_unavailable', 'diff_too_large', 'anchor_outside_diff']);
export type EvalCaseDraftWarning = z.infer<typeof EvalCaseDraftWarning>;

export const EvalOwnerOption = z.object({
  kind: EvalOwnerKind,
  id: z.string(),
  name: z.string(),
});
export type EvalOwnerOption = z.infer<typeof EvalOwnerOption>;

export const EvalCaseDraft = z.object({
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
  name: z.string(),
  status: EvalCaseStatus,
  input: EvalCaseInput,
  expectations: z.array(EvalExpectation).max(EVAL_MAX_EXPECTATIONS),
  notes: z.string().nullish(),
  source_finding_id: z.string(),
  warnings: z.array(EvalCaseDraftWarning),
  owner_options: z.array(EvalOwnerOption),
});
export type EvalCaseDraft = z.infer<typeof EvalCaseDraft>;

export const EvalCaseCreate = z
  .object({
    name: z.string().min(1),
    status: EvalCaseStatus,
    input: EvalCaseInput,
    expectations: EvalExpectations,
    notes: z.string().nullish(),
    source_finding_id: z.string().nullish(),
    owner_kind: EvalOwnerKind,
    owner_id: z.string(),
  })
  .strict();
export type EvalCaseCreate = z.infer<typeof EvalCaseCreate>;

/** `input` is immutable after creation: any unknown key (including `input`) is a 422. */
export const EvalCaseUpdate = z
  .object({
    name: z.string().min(1).optional(),
    expectations: EvalExpectations.optional(),
    notes: z.string().nullish(),
    status: z.literal('confirmed').optional(),
  })
  .strict();
export type EvalCaseUpdate = z.infer<typeof EvalCaseUpdate>;

export const EvalCaseLink = z.object({
  finding_id: z.string(),
  case_id: z.string(),
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
});
export type EvalCaseLink = z.infer<typeof EvalCaseLink>;

// ---- Run config ----
export const EvalAgentConfig = z.object({
  kind: z.literal('agent'),
  agent_version: z.number().int(),
  fingerprint: z.string(),
  provider: z.string(),
  model: z.string(),
  strategy: z.string(),
  system_prompt: z.string(),
  skills: z.array(z.object({ id: z.string(), name: z.string(), version: z.number().int() })),
});
export type EvalAgentConfig = z.infer<typeof EvalAgentConfig>;

export const EvalSkillConfig = z.object({
  kind: z.literal('skill'),
  skill_id: z.string(),
  skill_version: z.number().int(),
  skill_body: z.string(),
  host_agent: z.object({
    id: z.string(),
    name: z.string(),
    version: z.number().int(),
    provider: z.string(),
    model: z.string(),
    strategy: z.string(),
    system_prompt: z.string(),
  }),
  fingerprint: z.string(),
});
export type EvalSkillConfig = z.infer<typeof EvalSkillConfig>;

export const EvalRunConfig = z.discriminatedUnion('kind', [EvalAgentConfig, EvalSkillConfig]);
export type EvalRunConfig = z.infer<typeof EvalRunConfig>;

export const EvalRunMetrics = z.object({
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  grounding_pass_rate: z.number().nullable(),
  invalid_citations: z.number().int(),
  cases_passed: z.number().int(),
  cases_total: z.number().int(),
  cases_errored: z.number().int(),
  tp: z.number().int(),
  fp_must_not_flag: z.number().int(),
  fp_unlabelled: z.number().int(),
  duplicates: z.number().int(),
});
export type EvalRunMetrics = z.infer<typeof EvalRunMetrics>;

export const EvalRun = z.object({
  id: z.string(),
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
  owner_name: z.string(),
  scope: EvalRunScope,
  case_id: z.string().nullish(),
  case_name: z.string().nullish(),
  status: EvalRunStatus,
  error: z.string().nullish(),
  started_at: z.string(),
  finished_at: z.string().nullish(),
  duration_ms: z.number().int().nullish(),
  progress: z.object({ done: z.number().int(), total: z.number().int() }),
  dataset: z.object({ version: z.string(), case_count: z.number().int() }),
  config: EvalRunConfig,
  config_version: z.number().int(),
  config_note: z.string().nullish(),
  metrics: EvalRunMetrics.nullable(),
  cost_usd: z.number().nullable(),
  cost_partial: z.boolean(),
  trials: z.literal(1),
});
export type EvalRun = z.infer<typeof EvalRun>;

// ---- Results ----
export const EvalScoredFinding = z.object({
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  title: z.string(),
  severity: z.string(),
  category: z.string(),
  rationale: z.string(),
  classification: EvalFindingClass,
});
export type EvalScoredFinding = z.infer<typeof EvalScoredFinding>;

export const EvalDroppedFinding = z.object({
  finding: z.object({
    file: z.string(),
    start_line: z.number().int(),
    end_line: z.number().int(),
    title: z.string(),
  }),
  reason: z.string(),
});
export type EvalDroppedFinding = z.infer<typeof EvalDroppedFinding>;

export const EvalRunCaseResult = z.object({
  case_id: z.string().nullable(),
  case_name: z.string(),
  status: EvalCaseResultStatus,
  error: z.string().nullish(),
  expectations: z.array(
    z.object({
      expectation: EvalExpectation,
      matched_finding_index: z.number().int().nullable(),
    }),
  ),
  findings: z.array(EvalScoredFinding),
  dropped: z.array(EvalDroppedFinding),
  duration_ms: z.number().int().nullable(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
});
export type EvalRunCaseResult = z.infer<typeof EvalRunCaseResult>;

export const EvalRunDetail = z.object({
  run: EvalRun,
  results: z.array(EvalRunCaseResult),
});
export type EvalRunDetail = z.infer<typeof EvalRunDetail>;

// ---- Compare ----
export const EvalRunComparison = z.object({
  base: EvalRun,
  head: EvalRun,
  same_dataset: z.boolean(),
  dataset_diff: z.object({
    added: z.number().int(),
    removed: z.number().int(),
    changed: z.number().int(),
  }),
  metric_deltas: z.object({
    recall: z.number().nullable(),
    precision: z.number().nullable(),
    grounding_pass_rate: z.number().nullable(),
  }),
  config_diff: z.object({
    system_prompt_changed: z.boolean(),
    model_changed: z.boolean(),
    provider_changed: z.boolean(),
    strategy_changed: z.boolean(),
    skills_added: z.array(z.string()),
    skills_removed: z.array(z.string()),
    skills_version_changed: z.array(z.string()),
  }),
  case_changes: z
    .array(
      z.object({
        case_id: z.string(),
        case_name: z.string(),
        base_status: EvalCaseResultStatus.nullable(),
        head_status: EvalCaseResultStatus.nullable(),
      }),
    )
    .nullable(),
});
export type EvalRunComparison = z.infer<typeof EvalRunComparison>;

// ---- Trend / regression / dashboards ----
export const EvalTrendPoint = z.object({
  run_id: z.string(),
  started_at: z.string(),
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  grounding_pass_rate: z.number().nullable(),
  model: z.string(),
  config_version: z.number().int(),
  fingerprint: z.string(),
  dataset_version: z.string(),
  case_count: z.number().int(),
  cost_usd: z.number().nullable(),
  cost_partial: z.boolean(),
  trials: z.number().int(),
  dataset_changed_from_previous: z.boolean(),
});
export type EvalTrendPoint = z.infer<typeof EvalTrendPoint>;

const EvalMetricDelta = z.object({ metric: EvalMetricName, delta_points: z.number() });

export const EvalRegression = z.object({
  base_run_id: z.string(),
  head_run_id: z.string(),
  newly_failing_cases: z.number().int(),
  regressed: z.array(EvalMetricDelta),
  improved: z.array(EvalMetricDelta),
});
export type EvalRegression = z.infer<typeof EvalRegression>;

export const EvalSparklinePoint = z.object({
  run_id: z.string(),
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  grounding_pass_rate: z.number().nullable(),
});
export type EvalSparklinePoint = z.infer<typeof EvalSparklinePoint>;

export const EvalOwnerDashboard = z.object({
  owner: z.object({
    kind: EvalOwnerKind,
    id: z.string(),
    name: z.string(),
    model: z.string(),
    host_agent: z.object({ id: z.string(), name: z.string() }).nullish(),
  }),
  current_config: z.object({
    version: z.number().int(),
    fingerprint: z.string(),
    note: z.string().nullable(),
  }),
  confirmed_cases: z.number().int(),
  latest: EvalRun.nullable(),
  deltas: z
    .object({
      recall: z.number().nullable(),
      precision: z.number().nullable(),
      grounding_pass_rate: z.number().nullable(),
    })
    .nullable(),
  sparkline: z.array(EvalSparklinePoint),
  trend: z.array(EvalTrendPoint),
  regression: EvalRegression.nullable(),
  runs: z.array(EvalRun),
});
export type EvalOwnerDashboard = z.infer<typeof EvalOwnerDashboard>;

export const EvalOwnerCard = z.object({
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
  name: z.string(),
  model: z.string(),
  last_run: EvalRun.nullable(),
  last_completed: EvalRun.nullable(),
  sparkline: z.array(EvalSparklinePoint),
});
export type EvalOwnerCard = z.infer<typeof EvalOwnerCard>;

export const EvalWorkspaceDashboard = z.object({
  agents: z.array(EvalOwnerCard),
  skills: z.array(EvalOwnerCard),
  recent_runs: z.array(EvalRun),
});
export type EvalWorkspaceDashboard = z.infer<typeof EvalWorkspaceDashboard>;

export const EvalRunAllResult = z.object({
  started: z.array(z.object({ agent_id: z.string(), agent_name: z.string(), run_id: z.string() })),
  skipped: z.array(
    z.object({
      agent_id: z.string(),
      agent_name: z.string(),
      reason: z.enum(['disabled', 'no_confirmed_cases', 'active_run']),
    }),
  ),
});
export type EvalRunAllResult = z.infer<typeof EvalRunAllResult>;

// ---- Promote ----
const NamedRef = z.object({ id: z.string(), name: z.string() });

export const EvalSkillNotRolledBack = z.object({
  id: z.string(),
  name: z.string(),
  run_version: z.number().int(),
  current_version: z.number().int(),
});
export type EvalSkillNotRolledBack = z.infer<typeof EvalSkillNotRolledBack>;

export const EvalPromotePreview = z.object({
  run_id: z.string(),
  is_current: z.boolean(),
  frozen: EvalRunConfig,
  current: EvalRunConfig,
  omitted_skills: z.array(NamedRef),
  skills_not_rolled_back: z.array(EvalSkillNotRolledBack),
});
export type EvalPromotePreview = z.infer<typeof EvalPromotePreview>;

export const PromoteResult = z.object({
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
  new_version: z.number().int(),
  promoted_from_run_id: z.string(),
  omitted_skills: z.array(NamedRef),
  skills_not_rolled_back: z.array(EvalSkillNotRolledBack),
});
export type PromoteResult = z.infer<typeof PromoteResult>;

// ---- Skill eval settings ----
export const SkillEvalSettings = z.object({
  skill_id: z.string(),
  host_agent_id: z.string().nullable(),
  host_agent_is_default: z.boolean(),
});
export type SkillEvalSettings = z.infer<typeof SkillEvalSettings>;

export const SkillEvalSettingsUpdate = z.object({
  host_agent_id: z.string().nullable(),
});
export type SkillEvalSettingsUpdate = z.infer<typeof SkillEvalSettingsUpdate>;
