/* hooks/brief.ts — React Query hooks for the PR Brief
   (GET /pulls/:id/brief, POST /pulls/:id/brief). */
"use client";

import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { BriefTrigger, PrBriefResponse } from "@devdigest/shared";

/** Query-options factories for the brief domain (key + fetcher together). */
export const briefQueries = {
  forPull: (prId: string) =>
    queryOptions({
      queryKey: ["pr-brief", prId] as const,
      queryFn: () => api.get<PrBriefResponse>(`/pulls/${prId}/brief`),
    }),
};

/** The PR's stored brief; always refetched on mount, polls every 2 s only while a generation runs. */
export function usePrBrief(prId: string | null) {
  return useQuery({
    ...briefQueries.forPull(prId ?? ""),
    enabled: !!prId,
    staleTime: 0,
    refetchInterval: (q) => (q.state.data?.generating ? 2000 : false),
  });
}

/** Generate (or regenerate) now; the response replaces the cached brief. No toast: the error is shown inline. */
export function useGenerateBrief(prId: string | null) {
  const qc = useQueryClient();
  const key = briefQueries.forPull(prId ?? "").queryKey;
  return useMutation({
    mutationFn: (trigger: BriefTrigger) => api.post<PrBriefResponse>(`/pulls/${prId}/brief`, { trigger }),
    onSuccess: (res) => qc.setQueryData(key, res),
    onError: () => {
      qc.invalidateQueries({ queryKey: key });
    },
  });
}
