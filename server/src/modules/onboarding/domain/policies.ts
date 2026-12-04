import type { IndexSnapshot, Readiness, TourRepo, TourSections } from './types.js';

export const GENERATION_TIMEOUT_MS = 120_000;
export const TOKEN_LIMIT = 60_000;
/** 10% margin under TOKEN_LIMIT: the tokenizer is an approximation of the provider's. */
export const TOKEN_TARGET = 54_000;
/** A queued/running job older than this is treated as stale (JobRunner never reconciles rows after a restart). */
export const BUSY_WINDOW_MS = 15 * 60_000;

export const BOUNDS = {
  paragraphs: { min: 1, max: 3 },
  components: { min: 3, max: 12 },
  critical: { min: 3, max: 8 },
  commands: { min: 1, max: 10 },
  reading: { min: 3, max: 10 },
} as const;

/** not_ready > nothing_to_tour > no_api_key > ready. */
export function readinessOf(input: {
  repo: Pick<TourRepo, 'cloned'>;
  busy: boolean;
  index: IndexSnapshot;
  hasKey: boolean;
}): Readiness {
  const { repo, busy, index, hasKey } = input;
  const indexUsable = index.status === 'full' || index.status === 'partial';
  if (!repo.cloned || busy || !indexUsable || index.degraded || index.sha === '') return 'not_ready';
  if (index.filesIndexed <= 0) return 'nothing_to_tour';
  if (!hasKey) return 'no_api_key';
  return 'ready';
}

/** A saved tour is stale when the latest indexed commit differs from the tour's. */
export function isStale(tour: { commitSha: string } | null, index: Pick<IndexSnapshot, 'sha'>): boolean {
  return tour !== null && index.sha !== '' && tour.commitSha !== index.sha;
}

/** The automatic run after the first index never overwrites or retries anything. */
export function autoRunAllowed(input: {
  readiness: Readiness;
  hasTour: boolean;
  hasGeneration: boolean;
}): boolean {
  return input.readiness === 'ready' && !input.hasTour && !input.hasGeneration;
}

export function countOkSections(sections: TourSections): number {
  return [sections.architecture, sections.criticalPaths, sections.runLocally, sections.readingPath].filter(
    (s) => s.status === 'ok',
  ).length;
}

export function outcomeOf(sections: TourSections): 'ok' | 'partial' | 'failed' {
  const ok = countOkSections(sections);
  if (ok === 4) return 'ok';
  return ok === 0 ? 'failed' : 'partial';
}
