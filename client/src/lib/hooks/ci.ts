/* hooks/ci.ts — React Query hooks for "Export to CI": the agent's CI tab, the wizard
   (target check, preview, workflow check, install, zip) and the CI Runs page. Keys live under ["ci", …]. */
"use client";

import { infiniteQueryOptions, queryOptions, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiFetchBlob } from "../api";
import type {
  AgentCiView,
  CiInstallRequest,
  CiInstallResult,
  CiPreview,
  CiPreviewRequest,
  CiRunsPage,
  CiSyncRequest,
  CiSyncResult,
  CiTargetCheck,
  CiWorkflowCheck,
} from "@devdigest/shared";

export const CI_RUNS_PAGE_SIZE = 50;

/** Query-options factories for the CI domain (key + fetcher together). Keys go general → specific. */
export const ciQueries = {
  all: () => ["ci"] as const,
  agent: (agentId: string) =>
    queryOptions({
      queryKey: ["ci", "agent", agentId] as const,
      queryFn: () => api.get<AgentCiView>(`/agents/${agentId}/ci`),
    }),
  runs: () =>
    infiniteQueryOptions({
      queryKey: ["ci", "runs"] as const,
      initialPageParam: null as string | null,
      queryFn: ({ pageParam }) => {
        const qs = new URLSearchParams({ limit: String(CI_RUNS_PAGE_SIZE) });
        if (pageParam) qs.set("cursor", pageParam);
        return api.get<CiRunsPage>(`/ci/runs?${qs.toString()}`);
      },
      getNextPageParam: (p: CiRunsPage) => p.next_cursor,
    }),
  target: (agentId: string, repoId: string | null | undefined) =>
    queryOptions({
      queryKey: ["ci", "target", agentId, repoId] as const,
      queryFn: () => api.get<CiTargetCheck>(`/agents/${agentId}/ci/target?repo_id=${encodeURIComponent(repoId ?? "")}`),
      enabled: !!repoId,
    }),
  preview: (agentId: string, req: CiPreviewRequest) =>
    queryOptions({
      queryKey: ["ci", "preview", agentId, req] as const,
      queryFn: () => api.post<CiPreview>(`/agents/${agentId}/ci/preview`, req),
    }),
  /** The caller debounces `text`. */
  workflowCheck: (text: string) =>
    queryOptions({
      queryKey: ["ci", "workflow-check", text] as const,
      queryFn: () => api.post<CiWorkflowCheck>("/ci/workflow/check", { workflow: text }),
    }),
};

export function useAgentCi(agentId: string) {
  return useQuery(ciQueries.agent(agentId));
}

export function useCiRuns() {
  return useInfiniteQuery(ciQueries.runs());
}

export function useCiTarget(agentId: string, repoId: string | null | undefined) {
  return useQuery(ciQueries.target(agentId, repoId));
}

export function useCiPreview(agentId: string, req: CiPreviewRequest | null) {
  return useQuery({
    ...ciQueries.preview(agentId, req as CiPreviewRequest),
    enabled: req !== null,
  });
}

export function useCiWorkflowCheck(text: string | null) {
  return useQuery({
    ...ciQueries.workflowCheck(text ?? ""),
    enabled: text !== null,
  });
}

export function useCiInstall(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: CiInstallRequest) => api.post<CiInstallResult>(`/agents/${agentId}/ci/install`, req),
    onSettled: () => qc.invalidateQueries({ queryKey: ciQueries.all() }),
  });
}

export function useCiZip(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: CiInstallRequest) =>
      apiFetchBlob(`/agents/${agentId}/ci/zip`, { method: "POST", body: JSON.stringify(req) }),
    onSettled: () => qc.invalidateQueries({ queryKey: ciQueries.all() }),
  });
}

export function useCiSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: CiSyncRequest = {}) => api.post<CiSyncResult>("/ci/sync", req),
    onSettled: () => qc.invalidateQueries({ queryKey: ciQueries.all() }),
  });
}
