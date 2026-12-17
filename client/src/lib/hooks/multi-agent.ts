/* hooks/multi-agent.ts — data for the multi-agent review feature: run detail,
   live status (one multiplexed SSE stream per run), agent estimates, start
   mutation and finding actions. */
"use client";

import React from "react";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, API_BASE } from "../api";
import { reviewQueries } from "./reviews";
import { parseRunDoneEvent } from "./parse-run-done-event";
import type {
  AgentEstimate,
  FindingActionKind,
  MultiAgentRunDetail,
  MultiAgentRunStarted,
  ReviewRecord,
} from "@devdigest/shared";

/** Max reopens of the status stream per mount (a server restart ends it). */
const MAX_REOPENS = 3;
const REOPEN_DELAY_MS = 1000;

export const multiAgentQueries = {
  detail: (id: string | null | undefined) =>
    queryOptions({
      queryKey: ["multi-agent-run", id] as const,
      queryFn: () => api.get<MultiAgentRunDetail>(`/multi-agent-runs/${id}`),
    }),
  estimates: () =>
    queryOptions({
      queryKey: ["agent-estimates"] as const,
      queryFn: () => api.get<AgentEstimate[]>("/agent-estimates"),
    }),
};

/** One multi-agent run. No polling — live changes come from useMultiAgentLiveStatus. */
export function useMultiAgentRun(id: string | null | undefined) {
  return useQuery({ ...multiAgentQueries.detail(id), enabled: !!id });
}

/**
 * Keeps the run detail fresh over ONE EventSource while any agent is running.
 * Each `run_done` frame refetches the detail; when the stream ends or errors it
 * refetches once more and reopens after 1 s while a member still runs
 * (at most MAX_REOPENS times).
 */
export function useMultiAgentLiveStatus(
  id: string | null | undefined,
  detail: MultiAgentRunDetail | undefined,
) {
  const qc = useQueryClient();
  const [attempt, setAttempt] = React.useState(0);
  const hasRunning = !!detail?.agents.some((a) => a.status === "running");

  React.useEffect(() => {
    if (!id || !hasRunning) return;
    const invalidate = () => {
      void qc.invalidateQueries({ queryKey: multiAgentQueries.detail(id).queryKey });
    };
    const es = new EventSource(`${API_BASE}/multi-agent-runs/${id}/events`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    es.addEventListener("run_done", ((ev: MessageEvent) => {
      if (parseRunDoneEvent(ev.data)) invalidate();
    }) as EventListener);
    es.onerror = () => {
      es.close();
      invalidate();
      if (attempt < MAX_REOPENS) {
        timer = setTimeout(() => setAttempt((a) => a + 1), REOPEN_DELAY_MS);
      }
    };
    return () => {
      es.close();
      if (timer) clearTimeout(timer);
    };
  }, [id, hasRunning, attempt, qc]);
}

/** Per-agent averages over the last 10 completed runs. */
export function useAgentEstimates() {
  return useQuery(multiAgentQueries.estimates());
}

/** Start a multi-agent run on a PR with the ticked agents. */
export function useStartMultiAgentRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ prId, agentIds }: { prId: string; agentIds: string[] }) =>
      api.post<MultiAgentRunStarted>(`/pulls/${prId}/multi-agent-runs`, { agent_ids: agentIds }),
    onSuccess: (_d, { prId }) => {
      void qc.invalidateQueries({ queryKey: reviewQueries.runs(prId).queryKey });
      void qc.invalidateQueries({ queryKey: reviewQueries.activeRuns(prId).queryKey });
      void qc.invalidateQueries({ queryKey: reviewQueries.forPull(prId).queryKey });
      void qc.invalidateQueries({ queryKey: multiAgentQueries.estimates().queryKey });
    },
  });
}

/** Accept / dismiss a finding from the results page; the server also stamps its group siblings. */
export function useMultiAgentFindingAction(runId: string, prId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ findingId, action }: { findingId: string; action: FindingActionKind }) =>
      api.post<{ finding: ReviewRecord["findings"][number] }>(`/findings/${findingId}/${action}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: multiAgentQueries.detail(runId).queryKey });
      if (prId) void qc.invalidateQueries({ queryKey: reviewQueries.forPull(prId).queryKey });
    },
  });
}
