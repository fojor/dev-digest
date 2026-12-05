import { DomainError } from '../../_shared/domain/errors.js';
import type { BriefFailureCode } from './types.js';

export { PullNotFound } from '../../_shared/domain/errors.js';

/**
 * The generation failed. Internal: stored as the reason code only and never
 * mapped to an HTTP error. Carries no provider text (NFR8).
 */
export class BriefGenerationFailed extends DomainError {
  readonly code = 'brief_generation_failed';
  constructor(
    readonly reason: BriefFailureCode,
    /** The model resolved before the failure, when it came after resolution. */
    readonly model: { provider: string; model: string } | null = null,
  ) {
    super(`Brief generation failed: ${reason}`, { reason });
  }
}
