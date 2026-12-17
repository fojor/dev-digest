import type { SyncFailure } from './types.js';

/** Most actionable first: a missing token or right hides every other problem. */
const PRIORITY: readonly SyncFailure[] = ['no_token', 'permission', 'not_found', 'rate_limited', 'unreachable'];

/**
 * Reads a stored `last_sync_error`. Values written before the reason codes existed
 * (free-text messages) count as `unreachable`, which is what they used to mean.
 */
export function parseSyncFailure(stored: string | null): SyncFailure | null {
  if (stored === null) return null;
  return (PRIORITY as readonly string[]).includes(stored) ? (stored as SyncFailure) : 'unreachable';
}

/** The reason to show when several installed repos failed (NFR12). */
export function mostActionableFailure(list: readonly (SyncFailure | null)[]): SyncFailure | null {
  for (const reason of PRIORITY) if (list.includes(reason)) return reason;
  return null;
}
