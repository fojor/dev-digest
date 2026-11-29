import type { SmartDiffRole } from '@devdigest/shared';
import { CLASSIFICATION_RULES, FALLBACK_ROLE } from './constants.js';

/** Role of a PR file by its GitHub posix path: first matching rule wins, else core. */
export function classifyFile(path: string): SmartDiffRole {
  const p = path.startsWith('./') ? path.slice(2) : path;
  for (const rule of CLASSIFICATION_RULES) {
    if (rule.patterns.some((re) => re.test(p))) return rule.role;
  }
  return FALLBACK_ROLE;
}
