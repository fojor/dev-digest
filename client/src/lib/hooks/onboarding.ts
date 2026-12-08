/* hooks/onboarding.ts — React Query hooks for the Onboarding Tour page
   (GET /repos/:id/onboarding, polled; POST …/onboarding/generate). */
"use client";

import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { OnboardingView } from "@devdigest/shared";

const FAST_MS = 2_000;
const SLOW_MS = 5_000;

/** Poll fast while a generation runs or the repo is not ready; slowly otherwise. */
export function onboardingRefetchMs(view?: OnboardingView): number {
  if (!view) return FAST_MS;
  if (view.generation.status === "running" || view.readiness === "not_ready") return FAST_MS;
  return SLOW_MS;
}

/** Query-options factory for the tour view (key + fetcher together). */
export const onboardingQueries = {
  view: (repoId: string) =>
    queryOptions({
      queryKey: ["onboarding", repoId] as const,
      queryFn: () => api.get<OnboardingView>(`/repos/${repoId}/onboarding`),
      refetchInterval: (query) => onboardingRefetchMs(query.state.data),
      refetchIntervalInBackground: false,
    }),
};

export function useOnboardingTour(repoId: string) {
  return useQuery(onboardingQueries.view(repoId));
}

/** Start a generation; the 202 response (running view) is written to the cache. */
export function useGenerateOnboarding(repoId: string) {
  const qc = useQueryClient();
  const key = onboardingQueries.view(repoId).queryKey;
  return useMutation({
    mutationFn: () => api.post<OnboardingView>(`/repos/${repoId}/onboarding/generate`),
    onSuccess: (view) => qc.setQueryData(key, view),
    onError: () => qc.invalidateQueries({ queryKey: key }),
  });
}
