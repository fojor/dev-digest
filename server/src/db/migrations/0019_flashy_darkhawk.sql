CREATE TABLE "onboarding_generations" (
	"repo_id" uuid PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"trigger" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"failure_reason" text
);
--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "commit_sha" text NOT NULL;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "files_indexed" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "onboarding" ADD COLUMN "index_partial" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "onboarding_generations" ADD CONSTRAINT "onboarding_generations_repo_id_repos_id_fk" FOREIGN KEY ("repo_id") REFERENCES "public"."repos"("id") ON DELETE cascade ON UPDATE no action;