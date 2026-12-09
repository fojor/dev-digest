import { DomainError } from '../../_shared/domain/errors.js';

export class EvalCaseNotFound extends DomainError {
  readonly code = 'eval_case_not_found';
  constructor() {
    super('Eval case not found');
  }
}

export class EvalRunNotFound extends DomainError {
  readonly code = 'eval_run_not_found';
  constructor() {
    super('Eval run not found');
  }
}

export class EvalCaseExists extends DomainError {
  readonly code = 'eval_case_exists';
  constructor(caseId: string) {
    super('An eval case already exists for this finding', { case_id: caseId });
  }
}

export class EvalFindingNotEligible extends DomainError {
  readonly code = 'eval_finding_not_eligible';
  constructor(reason: string) {
    super(`Finding cannot become an eval case: ${reason}`);
  }
}

export class EvalNoConfirmedCases extends DomainError {
  readonly code = 'eval_no_confirmed_cases';
  constructor() {
    super('No confirmed eval cases');
  }
}

export class EvalRunActive extends DomainError {
  readonly code = 'eval_run_active';
  constructor(activeRunId: string) {
    super('An eval run is already in progress', { active_run_id: activeRunId });
  }
}

export class EvalNoHostAgent extends DomainError {
  readonly code = 'eval_no_host_agent';
  constructor() {
    super('No host agent is available to run this skill');
  }
}

export class EvalPromoteNotAllowed extends DomainError {
  readonly code = 'eval_promote_not_allowed';
  constructor(reason: string) {
    super(`Promote is not allowed: ${reason}`);
  }
}

export class EvalInvalidExpectations extends DomainError {
  readonly code = 'eval_invalid_expectations';
  constructor(message: string, details?: unknown) {
    super(message, details);
  }
}

export class EvalContradictoryExpectations extends DomainError {
  readonly code = 'eval_contradictory_expectations';
  constructor(details?: unknown) {
    super('A must_find and a must_not_flag expectation overlap on the same file', details);
  }
}

export class EvalDiffUnavailable extends DomainError {
  readonly code = 'eval_diff_unavailable';
  constructor() {
    super('Cannot capture diff for this finding');
  }
}

export class EvalDiffTooLarge extends DomainError {
  readonly code = 'eval_diff_too_large';
  constructor(maxBytes: number) {
    super(`Captured diff exceeds ${maxBytes} bytes`);
  }
}

/** Same codes as the agents / skills / reviews modules (already in DOMAIN_STATUS); eval cannot import them. */
export class EvalAgentNotFound extends DomainError {
  readonly code = 'agent_not_found';
  constructor() {
    super('Agent not found');
  }
}

export class EvalSkillNotFound extends DomainError {
  readonly code = 'skill_not_found';
  constructor() {
    super('Skill not found');
  }
}

export class EvalFindingNotFound extends DomainError {
  readonly code = 'finding_not_found';
  constructor() {
    super('Finding not found');
  }
}

export class EvalRunsNotComparable extends DomainError {
  readonly code = 'eval_runs_not_comparable';
  constructor(reason: string) {
    super(`Runs cannot be compared: ${reason}`);
  }
}
