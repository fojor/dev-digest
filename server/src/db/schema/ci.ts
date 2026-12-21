import {
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  jsonb,
  timestamp,
  doublePrecision,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { agents } from './agents';
import { workspaces } from './core';
import { repos } from './repos';
import { agentRuns } from './runs';

export const ciInstallations = pgTable(
  'ci_installations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    repoId: uuid('repo_id').references(() => repos.id, { onDelete: 'set null' }),
    repo: text('repo').notNull(),
    targetType: text('target_type', { enum: ['gha', 'circle', 'jenkins', 'cli'] }).notNull(),
    installedAt: timestamp('installed_at', { withTimezone: true }).defaultNow().notNull(),
    state: text('state', { enum: ['pr_open', 'pr_closed', 'manual', 'active', 'replaced'] })
      .notNull()
      .default('pr_open'),
    exportedVersion: integer('exported_version').notNull(),
    exportedFailOn: text('exported_fail_on').notNull(),
    exportedAgentName: text('exported_agent_name').notNull(),
    /** Last wizard choices: { triggers, post_as, install_method, workflow_override | null }. */
    choices: jsonb('choices').notNull(),
    prNumber: integer('pr_number'),
    prUrl: text('pr_url'),
    exportedAt: timestamp('exported_at', { withTimezone: true }).defaultNow().notNull(),
    activatedAt: timestamp('activated_at', { withTimezone: true }),
    replacedByAgentId: uuid('replaced_by_agent_id').references(() => agents.id, {
      onDelete: 'set null',
    }),
    /** Only workflow runs created after this instant are fetched on the next sync. */
    ingestAfter: timestamp('ingest_after', { withTimezone: true }),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    lastSyncError: text('last_sync_error'),
    lastRejectionReason: text('last_rejection_reason'),
    lastRejectionAt: timestamp('last_rejection_at', { withTimezone: true }),
  },
  (t) => ({
    agentRepoUq: uniqueIndex('ci_installations_agent_repo_uq').on(t.agentId, t.repo),
    wsRepoIdx: index('ci_installations_ws_repo_idx').on(t.workspaceId, t.repo),
  }),
);

export const ciRuns = pgTable(
  'ci_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ciInstallationId: uuid('ci_installation_id').references(() => ciInstallations.id, {
      onDelete: 'set null',
    }),
    agentRunId: uuid('agent_run_id')
      .notNull()
      .unique()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    repo: text('repo').notNull(),
    prNumber: integer('pr_number'),
    ranAt: timestamp('ran_at', { withTimezone: true }),
    status: text('status'),
    findingsCount: integer('findings_count'),
    costUsd: doublePrecision('cost_usd'),
    githubUrl: text('github_url'),
    source: text('source'),
    workflowRunId: bigint('workflow_run_id', { mode: 'number' }).notNull(),
    runAttempt: integer('run_attempt').notNull().default(1),
    commitSha: text('commit_sha'),
    verdict: text('verdict'),
    critical: integer('critical'),
    warning: integer('warning'),
    suggestion: integer('suggestion'),
    agentVersion: integer('agent_version'),
    runnerVersion: text('runner_version'),
  },
  (t) => ({
    runUq: uniqueIndex('ci_runs_repo_workflow_run_uq').on(t.repo, t.workflowRunId, t.runAttempt),
    wsRanAtIdx: index('ci_runs_ws_ran_at_idx').on(t.workspaceId, sql`${t.ranAt} desc`, sql`${t.id} desc`),
    installationRanAtIdx: index('ci_runs_installation_ran_at_idx').on(
      t.ciInstallationId,
      sql`${t.ranAt} desc`,
    ),
  }),
);
