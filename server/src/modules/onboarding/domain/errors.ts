import { DomainError, RepoNotFound } from '../../_shared/domain/errors.js';
import type { FailureReason } from './types.js';

export { RepoNotFound };

export class OnboardingRepoNotReady extends DomainError {
  readonly code = 'onboarding_repo_not_ready';
  constructor() {
    super('Repository is not ready yet');
  }
}

export class OnboardingNothingToTour extends DomainError {
  readonly code = 'onboarding_nothing_to_tour';
  constructor() {
    super('The index holds no source files to tour');
  }
}

export class OnboardingNoApiKey extends DomainError {
  readonly code = 'onboarding_no_api_key';
  constructor(provider: string) {
    super(`No API key for the Onboarding Tour provider (${provider})`, { provider });
  }
}

export class OnboardingInProgress extends DomainError {
  readonly code = 'onboarding_in_progress';
  constructor() {
    super('An onboarding tour is already being generated for this repository');
  }
}

/** Internal: a generation that ended without a usable tour. Never reaches HTTP. */
export class GenerationFailed extends DomainError {
  readonly code = 'onboarding_generation_failed';
  constructor(readonly reason: FailureReason) {
    super(`Onboarding generation failed: ${reason}`);
  }
}
