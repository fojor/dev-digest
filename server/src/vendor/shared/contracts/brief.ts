import { z } from 'zod';

/**
 * PR Brief building blocks: Intent, Blast radius, Risks, PR History,
 * Smart Diff. Composed into PrBrief.
 */

// ---- Intent ----
export const Intent = z.object({
  summary: z.string(),
  in_scope: z.array(z.string()),
  out_of_scope: z.array(z.string()),
});
export type Intent = z.infer<typeof Intent>;

export const IntentConfidence = z.enum(['high', 'medium', 'low']);
export type IntentConfidence = z.infer<typeof IntentConfidence>;

/** LLM structured output of the intent classifier; caps are enforced in the domain, not here. */
export const IntentClassification = Intent.extend({ confidence: IntentConfidence });
export type IntentClassification = z.infer<typeof IntentClassification>;

// ---- Blast radius ----
export const ChangedSymbol = z.object({
  name: z.string(),
  file: z.string(),
  kind: z.string(),
});
export type ChangedSymbol = z.infer<typeof ChangedSymbol>;

export const BlastCaller = z.object({
  name: z.string(),
  file: z.string(),
  line: z.number().int(),
});
export type BlastCaller = z.infer<typeof BlastCaller>;

export const DownstreamImpact = z.object({
  symbol: z.string(),
  callers: z.array(BlastCaller),
  endpoints_affected: z.array(z.string()),
  crons_affected: z.array(z.string()),
});
export type DownstreamImpact = z.infer<typeof DownstreamImpact>;

export const BlastRadius = z.object({
  changed_symbols: z.array(ChangedSymbol),
  downstream: z.array(DownstreamImpact),
  summary: z.string(),
});
export type BlastRadius = z.infer<typeof BlastRadius>;

/** Why a blast map may be incomplete. Mirrors repo-intel's degraded reasons. */
export const BlastDegradedReason = z.enum([
  'flag_off',
  'index_failed',
  'index_partial',
  'repo_too_large',
  'no_data',
]);
export type BlastDegradedReason = z.infer<typeof BlastDegradedReason>;

export const BlastStats = z.object({
  symbols: z.number().int(),
  callers: z.number().int(),
  endpoints: z.number().int(),
  crons: z.number().int(),
});
export type BlastStats = z.infer<typeof BlastStats>;

/** Endpoints and crons extracted from one caller file. */
export const BlastFileFacts = z.object({
  endpoints: z.array(z.string()),
  crons: z.array(z.string()),
});
export type BlastFileFacts = z.infer<typeof BlastFileFacts>;

/** `GET /pulls/:id/blast` response: the BlastRadius plus completeness and counts. */
export const PrBlastRadius = BlastRadius.extend({
  pr_id: z.string(),
  stats: BlastStats,
  degraded: z.boolean(),
  reason: BlastDegradedReason.nullable(),
  indexed_sha: z.string().nullable(),
  max_callers_per_symbol: z.number().int(),
  facts_by_file: z.record(BlastFileFacts),
});
export type PrBlastRadius = z.infer<typeof PrBlastRadius>;

// ---- Risks ----
export const RiskSeverity = z.enum(['high', 'medium', 'low']);
export type RiskSeverity = z.infer<typeof RiskSeverity>;

export const Risk = z.object({
  kind: z.string(),
  title: z.string(),
  explanation: z.string(),
  severity: RiskSeverity,
  file_refs: z.array(z.string()),
});
export type Risk = z.infer<typeof Risk>;

export const Risks = z.object({
  risks: z.array(Risk),
});
export type Risks = z.infer<typeof Risks>;

// ---- PR History ----
export const PrHistoryItem = z.object({
  pr_number: z.number().int(),
  title: z.string(),
  merged_at: z.string(),
  author: z.string(),
  files_overlap: z.array(z.string()),
  notes: z.string(),
});
export type PrHistoryItem = z.infer<typeof PrHistoryItem>;

export const PrHistory = z.object({
  history: z.array(PrHistoryItem),
});
export type PrHistory = z.infer<typeof PrHistory>;

// ---- Smart Diff ----
export const SmartDiffRole = z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
export type SmartDiffRole = z.infer<typeof SmartDiffRole>;

export const SmartDiffFile = z.object({
  path: z.string(),
  pseudocode_summary: z.string().nullish(),
  additions: z.number().int(),
  deletions: z.number().int(),
  finding_lines: z.array(z.number().int()),
});
export type SmartDiffFile = z.infer<typeof SmartDiffFile>;

export const SmartDiffGroup = z.object({
  role: SmartDiffRole,
  files: z.array(SmartDiffFile),
});
export type SmartDiffGroup = z.infer<typeof SmartDiffGroup>;

export const ProposedSplit = z.object({
  name: z.string(),
  files: z.array(z.string()),
});
export type ProposedSplit = z.infer<typeof ProposedSplit>;

export const SmartDiff = z.object({
  groups: z.array(SmartDiffGroup),
  split_suggestion: z.object({
    too_big: z.boolean(),
    total_lines: z.number().int(),
    proposed_splits: z.array(ProposedSplit),
  }),
});
export type SmartDiff = z.infer<typeof SmartDiff>;

// ---- PR Brief (PR Why + Risk Brief) ----
/** One place to start reading: a changed file, a new-side line and a one-sentence reason. */
export const ReviewFocusItem = z.object({
  file: z.string(),
  line: z.number().int(),
  reason: z.string(),
});
export type ReviewFocusItem = z.infer<typeof ReviewFocusItem>;

/** Facts the brief can be built from (used / missing / shortened lists in provenance). */
export const BriefFact = z.enum([
  'pr_title',
  'pr_description',
  'intent',
  'blast_radius',
  'changed_files',
  'changed_line_ranges',
  'linked_issue',
  'project_context',
]);
export type BriefFact = z.infer<typeof BriefFact>;

/** What started a generation: the user's button or the automatic run on Overview open. */
export const BriefTrigger = z.enum(['user', 'auto']);
export type BriefTrigger = z.infer<typeof BriefTrigger>;

/** Reason code of a failed generation; only the code is stored and shown, never provider text. */
export const BriefFailureReason = z.enum([
  'no_api_key',
  'provider_error',
  'timeout',
  'invalid_answer',
  'budget_exceeded',
]);
export type BriefFailureReason = z.infer<typeof BriefFailureReason>;

/** Where a stored brief came from: the "Based on" line of the UI. */
export const BriefProvenance = z.object({
  head_sha: z.string(),
  trigger: BriefTrigger,
  generated_at: z.string(),
  provider: z.string(),
  model: z.string(),
  facts_used: z.array(BriefFact),
  facts_missing: z.array(BriefFact),
  facts_shortened: z.array(BriefFact),
  intent_from_earlier_commit: z.boolean(),
  omitted_files: z.number().int(),
  removed_items: z.number().int(),
});
export type BriefProvenance = z.infer<typeof BriefProvenance>;

// ---- Composed PR Brief (stored in pr_brief.json `brief`) ----
export const PrBrief = z.object({
  summary: z.string(),
  risks: z.array(Risk),
  review_focus: z.array(ReviewFocusItem),
  provenance: BriefProvenance,
});
export type PrBrief = z.infer<typeof PrBrief>;

/** `GET` / `POST /pulls/:id/brief` response. */
export const PrBriefResponse = z.object({
  pr_id: z.string(),
  /** Current head commit of the PR. */
  head_sha: z.string(),
  brief: PrBrief.nullable(),
  generating: z.object({ trigger: BriefTrigger, head_sha: z.string() }).nullable(),
  auto_eligible: z.boolean(),
  /** An API key is configured for the provider of the workspace's Risk Brief model (Settings choice, else the default). Never the key itself. */
  model_key_configured: z.boolean(),
  last_failure: z
    .object({
      reason: BriefFailureReason,
      trigger: BriefTrigger,
      head_sha: z.string(),
      at: z.string(),
    })
    .nullable(),
});
export type PrBriefResponse = z.infer<typeof PrBriefResponse>;

/** `POST /pulls/:id/brief` body. */
export const GenerateBriefBody = z.object({ trigger: BriefTrigger });
export type GenerateBriefBody = z.infer<typeof GenerateBriefBody>;
