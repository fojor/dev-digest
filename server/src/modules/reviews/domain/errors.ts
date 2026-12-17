import { DomainError } from '../../_shared/domain/errors.js';

/** The agent named in a run request is not in the workspace. */
export class RunAgentNotFound extends DomainError {
  readonly code = 'agent_not_found';
  constructor() {
    super('Agent not found');
  }
}

export class InvalidRunRequest extends DomainError {
  readonly code = 'invalid_run_request';
  constructor() {
    super('Provide agentId or all:true');
  }
}

/** A multi-agent run is already in progress for the PR. */
export class MultiAgentRunActive extends DomainError {
  readonly code = 'multi_agent_run_active';
  constructor(readonly multiAgentRunId: string) {
    super('A multi-agent review is already running for this pull request', { multi_agent_run_id: multiAgentRunId });
  }
}

export class MultiAgentRunNotFound extends DomainError {
  readonly code = 'multi_agent_run_not_found';
  constructor() {
    super('Multi-agent run not found');
  }
}

export class FindingNotFound extends DomainError {
  readonly code = 'finding_not_found';
  constructor() {
    super('Finding not found');
  }
}

export class InvalidFindingAction extends DomainError {
  readonly code = 'invalid_action';
  constructor(action: string) {
    super(`Action '${action}' is not available in the starter`);
  }
}

export class ReviewNotFound extends DomainError {
  readonly code = 'review_not_found';
  constructor() {
    super('Review not found');
  }
}

export class RunTraceNotFound extends DomainError {
  readonly code = 'run_trace_not_found';
  constructor() {
    super('Run trace not found');
  }
}
