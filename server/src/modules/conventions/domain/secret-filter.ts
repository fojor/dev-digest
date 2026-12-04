import type { NormalizedCandidate } from './types.js';

import { containsSecret } from '../../_shared/domain/secret-patterns.js';

// Re-exported so the drift test (conventions-domain-filters.test.ts) keeps its import path.
export { SECRET_PATTERNS, GENERIC_SECRET, containsSecret } from '../../_shared/domain/secret-patterns.js';

/** Drop candidates whose rule text, category or evidence fragment carries a credential. */
export function dropSecrets<C extends NormalizedCandidate>(
  candidates: readonly C[],
): { kept: C[]; discarded: number } {
  const kept = candidates.filter(
    (c) => !containsSecret(c.rule) && !containsSecret(c.category) && !containsSecret(c.evidenceSnippet),
  );
  return { kept, discarded: candidates.length - kept.length };
}
