/* hooks/eval.ts — React Query hooks for the eval pipeline: cases, runs, dashboards,
   compare, promote and skill eval settings. Keys live under ["eval", …]. */
"use client";

import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import { hasActiveRun } from "../eval-format";
import type {
  EvalCase,
  EvalCaseCreate,
  EvalCaseDraft,
  EvalCaseLink,
  EvalCaseUpdate,
  EvalOwnerDashboard,
  EvalOwnerKind,
  EvalPromotePreview,
  EvalRun,
  EvalRunAllResult,
  EvalRunComparison,
  EvalRunDetail,
  EvalWorkspaceDashboard,
  PromoteResult,
  SkillEvalSettings,
  SkillEvalSettingsUpdate,
} from "@devdigest/shared";

/** While a run is queued or running the data is re-read every 3 s (AC-43). */
export const EVAL_POLL_MS = 3000;

const poll = (data: unknown) => (hasActiveRun(data) ? EVAL_POLL_MS : false);

const ownerPath = (kind: EvalOwnerKind, id: string) => `/${kind === "agent" ? "agents" : "skills"}/${id}`;

/** Query-options factories for the eval domain (key + fetcher together). */
export const evalQueries = {
  all: () => ["eval"] as const,
  ownerCases: (kind: EvalOwnerKind, id: string) =>
    queryOptions({
      queryKey: ["eval", "cases", kind, id] as const,
      queryFn: () => api.get<EvalCase[]>(`${ownerPath(kind, id)}/eval-cases`),
    }),
  case: (id: string) =>
    queryOptions({
      queryKey: ["eval", "case", id] as const,
      queryFn: () => api.get<EvalCase>(`/eval-cases/${id}`),
    }),
  caseLinks: (findingIds: readonly string[]) =>
    queryOptions({
      queryKey: ["eval", "case-links", [...findingIds].sort().join(",")] as const,
      queryFn: () => api.get<EvalCaseLink[]>(`/eval-cases/links?finding_ids=${findingIds.join(",")}`),
      enabled: findingIds.length > 0,
    }),
  draft: (findingId: string, enabled = false) =>
    queryOptions({
      queryKey: ["eval", "draft", findingId] as const,
      queryFn: () => api.get<EvalCaseDraft>(`/findings/${findingId}/eval-case-draft`),
      enabled,
      staleTime: 0,
      gcTime: 0,
    }),
  ownerDashboard: (kind: EvalOwnerKind, id: string, days: number) =>
    queryOptions({
      queryKey: ["eval", "dashboard", kind, id, days] as const,
      queryFn: () => api.get<EvalOwnerDashboard>(`${ownerPath(kind, id)}/eval-dashboard?days=${days}`),
      refetchInterval: (q) => poll(q.state.data),
    }),
  ownerRuns: (kind: EvalOwnerKind, id: string, days: number) =>
    queryOptions({
      queryKey: ["eval", "runs", kind, id, days] as const,
      queryFn: () => api.get<EvalRun[]>(`${ownerPath(kind, id)}/eval-runs?days=${days}`),
      refetchInterval: (q) => poll(q.state.data),
    }),
  run: (id: string) =>
    queryOptions({
      queryKey: ["eval", "run", id] as const,
      queryFn: () => api.get<EvalRunDetail>(`/eval-runs/${id}`),
      refetchInterval: (q) => poll(q.state.data),
    }),
  compare: (base: string, head: string) =>
    queryOptions({
      queryKey: ["eval", "compare", base, head] as const,
      queryFn: () => api.get<EvalRunComparison>(`/eval-runs/compare?base=${base}&head=${head}`),
    }),
  workspace: () =>
    queryOptions({
      queryKey: ["eval", "workspace"] as const,
      queryFn: () => api.get<EvalWorkspaceDashboard>("/eval/dashboard"),
      refetchInterval: (q) => poll(q.state.data),
    }),
  promotePreview: (runId: string) =>
    queryOptions({
      queryKey: ["eval", "promote-preview", runId] as const,
      queryFn: () => api.get<EvalPromotePreview>(`/eval-runs/${runId}/promote-preview`),
    }),
  skillSettings: (skillId: string) =>
    queryOptions({
      queryKey: ["eval", "skill-settings", skillId] as const,
      queryFn: () => api.get<SkillEvalSettings>(`/skills/${skillId}/eval-settings`),
    }),
};

// ---- Queries ----
export const useOwnerEvalCases = (kind: EvalOwnerKind, id: string) => useQuery(evalQueries.ownerCases(kind, id));
export const useEvalCase = (id: string) => useQuery(evalQueries.case(id));
export const useEvalCaseLinks = (findingIds: readonly string[]) => useQuery(evalQueries.caseLinks(findingIds));
export const useEvalCaseDraft = (findingId: string, enabled: boolean) =>
  useQuery(evalQueries.draft(findingId, enabled));
export const useOwnerEvalDashboard = (kind: EvalOwnerKind, id: string, days: number) =>
  useQuery(evalQueries.ownerDashboard(kind, id, days));
export const useOwnerEvalRuns = (kind: EvalOwnerKind, id: string, days: number) =>
  useQuery(evalQueries.ownerRuns(kind, id, days));
export const useEvalRun = (id: string) => useQuery(evalQueries.run(id));
export const useEvalCompare = (base: string, head: string) => useQuery(evalQueries.compare(base, head));
export const useEvalWorkspace = () => useQuery(evalQueries.workspace());
export const useEvalPromotePreview = (runId: string) => useQuery(evalQueries.promotePreview(runId));
export const useSkillEvalSettings = (skillId: string) => useQuery(evalQueries.skillSettings(skillId));

/** `active_run_id` of a 409 `eval_run_active` error, or null for any other error. */
export function activeRunIdOf(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== "eval_run_active") return null;
  const id = (err.details as { active_run_id?: unknown } | undefined)?.active_run_id;
  return typeof id === "string" ? id : null;
}

// ---- Mutations (each invalidates every ["eval", …] query) ----
function useEvalMutation<TVars, TData>(fn: (vars: TVars) => Promise<TData>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: evalQueries.all() }),
    // A rejected start (409 eval_run_active) means a run exists — refresh so it shows.
    onError: (err) => {
      if (activeRunIdOf(err)) qc.invalidateQueries({ queryKey: evalQueries.all() });
    },
  });
}

export const useCreateEvalCase = () =>
  useEvalMutation((body: EvalCaseCreate) => api.post<EvalCase>("/eval-cases", body));

export const useUpdateEvalCase = () =>
  useEvalMutation(({ id, patch }: { id: string; patch: EvalCaseUpdate }) =>
    api.patch<EvalCase>(`/eval-cases/${id}`, patch),
  );

export const useConfirmEvalCase = () =>
  useEvalMutation((id: string) => api.post<EvalCase>(`/eval-cases/${id}/confirm`));

export const useDeleteEvalCase = () => useEvalMutation((id: string) => api.del<void>(`/eval-cases/${id}`));

export const useStartOwnerRun = () =>
  useEvalMutation(({ kind, id }: { kind: EvalOwnerKind; id: string }) =>
    api.post<EvalRun>(`${ownerPath(kind, id)}/eval-runs`),
  );

export const useStartCaseRun = () =>
  useEvalMutation((caseId: string) => api.post<EvalRun>(`/eval-cases/${caseId}/runs`));

export const useRunAllAgents = () => useEvalMutation(() => api.post<EvalRunAllResult>("/eval/run-all"));

export const usePromoteRun = () =>
  useEvalMutation((runId: string) => api.post<PromoteResult>(`/eval-runs/${runId}/promote`));

export const useSetSkillHostAgent = () =>
  useEvalMutation(({ skillId, hostAgentId }: { skillId: string; hostAgentId: string | null }) =>
    api.put<SkillEvalSettings>(`/skills/${skillId}/eval-settings`, {
      host_agent_id: hostAgentId,
    } satisfies SkillEvalSettingsUpdate),
  );
