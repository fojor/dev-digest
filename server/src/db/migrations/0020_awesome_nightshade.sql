-- eval-pipeline: the eval tables are empty at this point, so the new NOT NULL
-- columns need no backfill (plan R3).
CREATE TABLE "eval_run_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"case_id" uuid,
	"case_name" text NOT NULL,
	"position" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"error" text,
	"frozen_input" jsonb NOT NULL,
	"frozen_expectations" jsonb NOT NULL,
	"case_fingerprint" text NOT NULL,
	"findings" jsonb,
	"dropped" jsonb,
	"expectation_matches" jsonb,
	"duration_ms" integer,
	"tokens_in" integer,
	"tokens_out" integer,
	"cost_usd" double precision
);
--> statement-breakpoint
CREATE TABLE "skill_eval_settings" (
	"skill_id" uuid PRIMARY KEY NOT NULL,
	"host_agent_id" uuid
);
--> statement-breakpoint
ALTER TABLE "eval_runs" DROP CONSTRAINT "eval_runs_case_id_eval_cases_id_fk";
--> statement-breakpoint
ALTER TABLE "eval_runs" ALTER COLUMN "case_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_versions" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "agent_id" uuid;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "skill_id" uuid;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "status" text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "source_finding_id" uuid;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "input" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "expectations" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "workspace_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "owner_kind" text NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "owner_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "agent_id" uuid;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "skill_id" uuid;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "scope" text NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "status" text NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "error" text;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "cases_done" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "cases_total" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "dataset_version" text NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "case_count" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "config_snapshot" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "config_fingerprint" text NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "config_version" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "grounding_pass_rate" double precision;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "invalid_citations" integer;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "cases_passed" integer;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "cases_errored" integer;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "tp" integer;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "fp_must_not_flag" integer;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "fp_unlabelled" integer;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "duplicates" integer;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "cost_partial" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD COLUMN "trials" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_run_results" ADD CONSTRAINT "eval_run_results_run_id_eval_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."eval_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_eval_settings" ADD CONSTRAINT "skill_eval_settings_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_eval_settings" ADD CONSTRAINT "skill_eval_settings_host_agent_id_agents_id_fk" FOREIGN KEY ("host_agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "eval_run_results_run_pos_idx" ON "eval_run_results" USING btree ("run_id","position");--> statement-breakpoint
CREATE INDEX "eval_run_results_case_idx" ON "eval_run_results" USING btree ("case_id");--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_source_finding_id_findings_id_fk" FOREIGN KEY ("source_finding_id") REFERENCES "public"."findings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_case_id_eval_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."eval_cases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "eval_cases_source_finding_uq" ON "eval_cases" USING btree ("source_finding_id") WHERE "eval_cases"."source_finding_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "eval_cases_owner_idx" ON "eval_cases" USING btree ("workspace_id","owner_kind","owner_id");--> statement-breakpoint
CREATE INDEX "eval_cases_agent_idx" ON "eval_cases" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "eval_cases_skill_idx" ON "eval_cases" USING btree ("skill_id");--> statement-breakpoint
CREATE UNIQUE INDEX "eval_runs_active_full_uq" ON "eval_runs" USING btree ("owner_id") WHERE "eval_runs"."scope" = 'full' AND "eval_runs"."status" IN ('queued', 'running');--> statement-breakpoint
CREATE UNIQUE INDEX "eval_runs_active_case_uq" ON "eval_runs" USING btree ("case_id") WHERE "eval_runs"."scope" = 'single_case' AND "eval_runs"."status" IN ('queued', 'running');--> statement-breakpoint
CREATE INDEX "eval_runs_ws_ran_idx" ON "eval_runs" USING btree ("workspace_id","ran_at");--> statement-breakpoint
CREATE INDEX "eval_runs_owner_ran_idx" ON "eval_runs" USING btree ("owner_id","ran_at");--> statement-breakpoint
CREATE INDEX "eval_runs_agent_idx" ON "eval_runs" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "eval_runs_skill_idx" ON "eval_runs" USING btree ("skill_id");--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_owner_ck" CHECK (("eval_cases"."owner_kind" = 'agent' AND "eval_cases"."agent_id" = "eval_cases"."owner_id" AND "eval_cases"."skill_id" IS NULL) OR ("eval_cases"."owner_kind" = 'skill' AND "eval_cases"."skill_id" = "eval_cases"."owner_id" AND "eval_cases"."agent_id" IS NULL));--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_owner_ck" CHECK (("eval_runs"."owner_kind" = 'agent' AND "eval_runs"."agent_id" = "eval_runs"."owner_id" AND "eval_runs"."skill_id" IS NULL) OR ("eval_runs"."owner_kind" = 'skill' AND "eval_runs"."skill_id" = "eval_runs"."owner_id" AND "eval_runs"."agent_id" IS NULL));