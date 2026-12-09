ALTER TABLE "eval_cases" DROP COLUMN "input_diff";--> statement-breakpoint
ALTER TABLE "eval_cases" DROP COLUMN "input_files";--> statement-breakpoint
ALTER TABLE "eval_cases" DROP COLUMN "input_meta";--> statement-breakpoint
ALTER TABLE "eval_cases" DROP COLUMN "expected_output";--> statement-breakpoint
ALTER TABLE "eval_runs" DROP COLUMN "actual_output";--> statement-breakpoint
ALTER TABLE "eval_runs" DROP COLUMN "pass";--> statement-breakpoint
ALTER TABLE "eval_runs" DROP COLUMN "citation_accuracy";