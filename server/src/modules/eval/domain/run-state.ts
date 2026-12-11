import type { CaseResult, RunStatus } from './types.js';

const ALLOWED: Record<RunStatus, RunStatus[]> = {
  queued: ['running', 'failed'],
  running: ['completed', 'failed'],
  completed: [],
  failed: [],
};

/**
 * Run state machine (AC-21). Owner deletion is not a transition: the run row is deleted with
 * its owner (D11), so there is no "owner deleted -> failed" edge.
 */
export function canTransition(from: RunStatus, to: RunStatus): boolean {
  return ALLOWED[from].includes(to);
}

export function isActive(status: RunStatus): boolean {
  return status === 'queued' || status === 'running';
}

export function isTerminal(status: RunStatus): boolean {
  return !isActive(status);
}

/** `failed` when every case errored, otherwise `completed` (AC-21, AC-22). */
export function finalStatus(
  results: readonly Pick<CaseResult, 'status'>[],
): 'completed' | 'failed' {
  return results.length > 0 && results.every((r) => r.status === 'errored') ? 'failed' : 'completed';
}
