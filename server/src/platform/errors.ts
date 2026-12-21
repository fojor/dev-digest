/**
 * Domain error taxonomy + structured API error envelope. The UX taxonomy
 * (toast/inline/full-screen) is the frontend's concern; the API returns a
 * stable structured body (ApiErrorBody): { error: { code, message, details } }.
 */

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode = 400,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found', details?: unknown) {
    super('not_found', message, 404, details);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: unknown) {
    super('validation_error', message, 422, details);
  }
}

export class ExternalServiceError extends AppError {
  constructor(message: string, details?: unknown) {
    super('external_service_error', message, 502, details);
  }
}

export class ConfigError extends AppError {
  constructor(message: string, details?: unknown) {
    super('config_error', message, 500, details);
  }
}

/**
 * HTTP status for each DomainError code (modules/_shared/domain/errors.ts).
 * Domain code never knows its status; the error handler in app.ts looks it up
 * here. An unmapped code falls back to 400.
 */
export const DOMAIN_STATUS: Readonly<Record<string, number>> = {
  agent_not_found: 404,
  agent_version_not_found: 404,
  skill_not_found: 404,
  skill_version_not_found: 404,
  invalid_skill_import: 400,
  repo_not_found: 404,
  invalid_repo_url: 400,
  invalid_run_request: 400,
  finding_not_found: 404,
  invalid_action: 400,
  review_not_found: 404,
  run_trace_not_found: 404,
  multi_agent_run_active: 409,
  multi_agent_run_not_found: 404,
  pull_not_found: 404,
  github_unavailable: 400,
  github_comment_failed: 400,
  conventions_repo_not_indexed: 409,
  conventions_scan_in_progress: 409,
  conventions_extraction_failed: 502,
  convention_not_found: 404,
  invalid_context_roots: 422,
  context_path_rejected: 422,
  context_doc_exists: 409,
  context_doc_too_large: 413,
  context_repo_not_ready: 409,
  context_doc_not_found: 404,
  onboarding_repo_not_ready: 409,
  onboarding_nothing_to_tour: 409,
  onboarding_no_api_key: 409,
  onboarding_in_progress: 409,
  eval_case_not_found: 404,
  eval_run_not_found: 404,
  eval_case_exists: 409,
  eval_finding_not_eligible: 409,
  eval_no_confirmed_cases: 409,
  eval_run_active: 409,
  eval_no_host_agent: 409,
  eval_promote_not_allowed: 409,
  eval_invalid_expectations: 422,
  eval_contradictory_expectations: 422,
  eval_diff_unavailable: 422,
  eval_diff_too_large: 422,
  eval_runs_not_comparable: 422,
  ci_model_not_on_openrouter: 409,
  ci_workflow_unsafe: 422,
  ci_replace_not_confirmed: 409,
  ci_runner_bundle_missing: 409,
  ci_install_failed: 502,
  ci_target_unsupported: 400,
  ci_no_triggers: 422,
};
