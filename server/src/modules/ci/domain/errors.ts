import { DomainError } from '../../_shared/domain/errors.js';
import type { InstallFailureReason, WorkflowIssue } from './types.js';

export class CiAgentNotFound extends DomainError {
  readonly code = 'agent_not_found';
  constructor() {
    super('Agent not found');
  }
}

export class CiModelNotOnOpenRouter extends DomainError {
  readonly code = 'ci_model_not_on_openrouter';
  constructor(provider: string, model: string) {
    super('This model has no OpenRouter id, so the CI runner cannot use it', { provider, model });
  }
}

export class CiWorkflowUnsafe extends DomainError {
  readonly code = 'ci_workflow_unsafe';
  constructor(errors: WorkflowIssue[]) {
    super('The workflow file is not safe to install', { errors });
  }
}

export class CiReplaceNotConfirmed extends DomainError {
  readonly code = 'ci_replace_not_confirmed';
  constructor(otherAgent: string) {
    super('The repository already runs another agent; confirm the replacement', { other_agent: otherAgent });
  }
}

export class CiRunnerBundleMissing extends DomainError {
  readonly code = 'ci_runner_bundle_missing';
  constructor() {
    super('Build the CI runner: cd agent-runner && pnpm build');
  }
}

export class CiInstallFailed extends DomainError {
  readonly code = 'ci_install_failed';
  constructor(reason: InstallFailureReason) {
    super(`Could not install the CI files: ${reason}`, { reason });
  }
}

export class CiTargetUnsupported extends DomainError {
  readonly code = 'ci_target_unsupported';
  constructor() {
    super('Only GitHub Actions is supported');
  }
}

export class CiNoTriggers extends DomainError {
  readonly code = 'ci_no_triggers';
  constructor() {
    super('Choose at least one pull_request trigger');
  }
}
