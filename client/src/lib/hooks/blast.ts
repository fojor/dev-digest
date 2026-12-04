/* hooks/blast.ts — React Query hooks for the PR blast radius card
   (GET /pulls/:id/blast). Not re-exported from hooks/index.ts: one consumer. */
"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { PrBlastRadius, PrHistory } from "@devdigest/shared";

/** Query-options factories for the blast domain (key + fetcher together). */
export const blastQueries = {
  forPull: (prId: string) =>
    queryOptions({
      queryKey: ["pr-blast", prId] as const,
      queryFn: () => api.get<PrBlastRadius>(`/pulls/${prId}/blast`),
    }),
  history: (prId: string) =>
    queryOptions({
      queryKey: ["pr-history", prId] as const,
      queryFn: () => api.get<PrHistory>(`/pulls/${prId}/history`),
    }),
};

/** The PR's blast radius, read server-side from the repo-intel index. */
export function usePrBlast(prId: string | null) {
  return useQuery({
    ...blastQueries.forPull(prId ?? ""),
    enabled: !!prId,
    staleTime: 60_000,
  });
}

/** Merged PRs that touched the same files (GitHub; fetched lazily, cached longer than the map). */
export function usePrHistory(prId: string | null) {
  return useQuery({
    ...blastQueries.history(prId ?? ""),
    enabled: !!prId,
    staleTime: 600_000,
  });
}
