import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
  doublePrecision,
  index,
  uniqueIndex,
  check,
} from 'drizzle-orm/pg-core';
import { workspaces } from './core';
import { pullRequests } from './pulls';
import { agents } from './agents';
import { skills } from './skills';
import { findings } from './reviews';

// ============================================================ Eval / Conformance / Compose

// Eval tables are reshaped for the eval pipeline (docs/features/eval-pipeline).
// They were empty before the reshape, so NOT NULL columns need no backfill.
// An owner (agent or skill) is hard-deleted by its own repository; the nullable
// `agent_id` / `skill_id` FKs cascade so its cases, runs and results go with it.

export const evalCases = pgTable(
  'eval_cases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ownerKind: text('owner_kind', { enum: ['skill', 'agent'] }).notNull(),
    ownerId: uuid('owner_id').notNull(),
    agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id').references(() => skills.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    status: text('status', { enum: ['draft', 'confirmed'] })
      .notNull()
      .default('draft'),
    sourceFindingId: uuid('source_finding_id').references(() => findings.id, { onDelete: 'set null' }),
    input: jsonb('input').notNull(),
    expectations: jsonb('expectations').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    // One case per source finding (AC-8: duplicate create -> 409).
    sourceFindingUq: uniqueIndex('eval_cases_source_finding_uq')
      .on(t.sourceFindingId)
      .where(sql`${t.sourceFindingId} IS NOT NULL`),
    ownerIdx: index('eval_cases_owner_idx').on(t.workspaceId, t.ownerKind, t.ownerId),
    // FK columns are not auto-indexed; cascades from agents/skills use these.
    agentIdx: index('eval_cases_agent_idx').on(t.agentId),
    skillIdx: index('eval_cases_skill_idx').on(t.skillId),
    ownerCk: check(
      'eval_cases_owner_ck',
      sql`(${t.ownerKind} = 'agent' AND ${t.agentId} = ${t.ownerId} AND ${t.skillId} IS NULL) OR (${t.ownerKind} = 'skill' AND ${t.skillId} = ${t.ownerId} AND ${t.agentId} IS NULL)`,
    ),
  }),
);

export const evalRuns = pgTable(
  'eval_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ownerKind: text('owner_kind', { enum: ['skill', 'agent'] }).notNull(),
    ownerId: uuid('owner_id').notNull(),
    agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id').references(() => skills.id, { onDelete: 'cascade' }),
    scope: text('scope', { enum: ['full', 'single_case'] }).notNull(),
    // Kept after the case is deleted: results hold a frozen copy of the case.
    caseId: uuid('case_id').references(() => evalCases.id, { onDelete: 'set null' }),
    status: text('status', { enum: ['queued', 'running', 'completed', 'failed'] }).notNull(),
    error: text('error'),
    // `ran_at` is the run's start time.
    ranAt: timestamp('ran_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    casesDone: integer('cases_done').notNull().default(0),
    casesTotal: integer('cases_total').notNull().default(0),
    datasetVersion: text('dataset_version').notNull(),
    caseCount: integer('case_count').notNull(),
    configSnapshot: jsonb('config_snapshot').notNull(),
    configFingerprint: text('config_fingerprint').notNull(),
    configVersion: integer('config_version').notNull(),
    recall: doublePrecision('recall'),
    precision: doublePrecision('precision'),
    groundingPassRate: doublePrecision('grounding_pass_rate'),
    invalidCitations: integer('invalid_citations'),
    casesPassed: integer('cases_passed'),
    casesErrored: integer('cases_errored'),
    tp: integer('tp'),
    fpMustNotFlag: integer('fp_must_not_flag'),
    fpUnlabelled: integer('fp_unlabelled'),
    duplicates: integer('duplicates'),
    durationMs: integer('duration_ms'),
    costUsd: doublePrecision('cost_usd'),
    costPartial: boolean('cost_partial').notNull().default(false),
    trials: integer('trials').notNull().default(1),
  },
  (t) => ({
    // DB guarantee for the "one active run" gates (AC-19, AC-50).
    activeFullUq: uniqueIndex('eval_runs_active_full_uq')
      .on(t.ownerId)
      .where(sql`${t.scope} = 'full' AND ${t.status} IN ('queued', 'running')`),
    activeCaseUq: uniqueIndex('eval_runs_active_case_uq')
      .on(t.caseId)
      .where(sql`${t.scope} = 'single_case' AND ${t.status} IN ('queued', 'running')`),
    wsRanIdx: index('eval_runs_ws_ran_idx').on(t.workspaceId, t.ranAt),
    ownerRanIdx: index('eval_runs_owner_ran_idx').on(t.ownerId, t.ranAt),
    agentIdx: index('eval_runs_agent_idx').on(t.agentId),
    skillIdx: index('eval_runs_skill_idx').on(t.skillId),
    ownerCk: check(
      'eval_runs_owner_ck',
      sql`(${t.ownerKind} = 'agent' AND ${t.agentId} = ${t.ownerId} AND ${t.skillId} IS NULL) OR (${t.ownerKind} = 'skill' AND ${t.skillId} = ${t.ownerId} AND ${t.agentId} IS NULL)`,
    ),
  }),
);

export const evalRunResults = pgTable(
  'eval_run_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => evalRuns.id, { onDelete: 'cascade' }),
    // No FK: the result keeps its frozen copy after the case is deleted (AC-14).
    caseId: uuid('case_id'),
    caseName: text('case_name').notNull(),
    position: integer('position').notNull(),
    status: text('status', { enum: ['pending', 'passed', 'failed', 'errored'] })
      .notNull()
      .default('pending'),
    error: text('error'),
    frozenInput: jsonb('frozen_input').notNull(),
    frozenExpectations: jsonb('frozen_expectations').notNull(),
    caseFingerprint: text('case_fingerprint').notNull(),
    findings: jsonb('findings'),
    dropped: jsonb('dropped'),
    expectationMatches: jsonb('expectation_matches'),
    durationMs: integer('duration_ms'),
    tokensIn: integer('tokens_in'),
    tokensOut: integer('tokens_out'),
    costUsd: doublePrecision('cost_usd'),
  },
  (t) => ({
    runPosIdx: index('eval_run_results_run_pos_idx').on(t.runId, t.position),
    caseIdx: index('eval_run_results_case_idx').on(t.caseId),
  }),
);

export const skillEvalSettings = pgTable('skill_eval_settings', {
  skillId: uuid('skill_id')
    .primaryKey()
    .references(() => skills.id, { onDelete: 'cascade' }),
  hostAgentId: uuid('host_agent_id').references(() => agents.id, { onDelete: 'set null' }),
});

export const conformanceChecks = pgTable('conformance_checks', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  specId: text('spec_id').notNull(),
  completenessPct: doublePrecision('completeness_pct'),
  items: jsonb('items'),
});

export const composedReviews = pgTable('composed_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  verdict: text('verdict'),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  githubReviewId: text('github_review_id'),
});
