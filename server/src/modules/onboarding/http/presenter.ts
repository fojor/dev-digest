import type { OnboardingView, OnboardingTour } from '@devdigest/shared';
import type { OnboardingViewModel } from '../application/onboarding.service.js';
import type { Tour } from '../domain/types.js';

function presentTour(t: Tour): OnboardingTour {
  return {
    commit_sha: t.commitSha,
    files_indexed: t.filesIndexed,
    index_partial: t.indexPartial,
    generated_at: t.generatedAt.toISOString(),
    architecture: t.architecture,
    critical_paths: t.criticalPaths,
    run_locally: t.runLocally,
    reading_path: t.readingPath,
  };
}

/** Domain view model → snake_case `OnboardingView` contract (ISO dates). */
export function presentView(v: OnboardingViewModel): OnboardingView {
  return {
    repo_full_name: v.repo.fullName,
    repo_name: v.repo.name,
    readiness: v.readiness,
    provider: v.provider,
    latest_indexed_sha: v.latestSha,
    stale: v.stale,
    generation: {
      status: v.generation.status,
      trigger: v.generation.trigger,
      started_at: v.generation.startedAt ? v.generation.startedAt.toISOString() : null,
      failure: v.generation.failure,
    },
    tour: v.tour ? presentTour(v.tour) : null,
  };
}
