import { DomainError } from '../../_shared/domain/errors.js';
import type { RootsProblem, WriteRejection } from './types.js';

export class InvalidContextRoots extends DomainError {
  readonly code = 'invalid_context_roots';
  constructor(details: { index: number; pattern: string; reason: RootsProblem }) {
    super('Invalid context roots', details);
  }
}

export class ContextPathRejected extends DomainError {
  readonly code = 'context_path_rejected';
  constructor(reason: WriteRejection) {
    super(`Path rejected: ${reason}`, { reason });
  }
}

export class ContextDocExists extends DomainError {
  readonly code = 'context_doc_exists';
  constructor() {
    super('A document with this path already exists');
  }
}

export class ContextDocTooLarge extends DomainError {
  readonly code = 'context_doc_too_large';
  constructor(limitBytes: number) {
    super(`Document exceeds ${limitBytes} bytes`, { limit_bytes: limitBytes });
  }
}

export class ContextRepoNotReady extends DomainError {
  readonly code = 'context_repo_not_ready';
  constructor() {
    super('Repository is not ready yet');
  }
}

export class ContextDocNotFound extends DomainError {
  readonly code = 'context_doc_not_found';
  constructor() {
    super('Document not found');
  }
}

export class ContextAgentNotFound extends DomainError {
  readonly code = 'agent_not_found';
  constructor() {
    super('Agent not found');
  }
}

export class ContextSkillNotFound extends DomainError {
  readonly code = 'skill_not_found';
  constructor() {
    super('Skill not found');
  }
}
