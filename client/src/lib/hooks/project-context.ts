/* hooks/project-context.ts — React Query hooks for Project Context: the repo's
   markdown docs (page), per-repo roots, and the docs attached to an agent or a
   skill (editor Context tabs). Not re-exported from hooks/index.ts. */
"use client";

import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";
import type {
  AgentContext,
  ContextDoc,
  ContextDocContent,
  ContextDocCreate,
  ContextListing,
  SkillContext,
} from "@devdigest/shared";
import { api } from "../api";
import { notify } from "../toast";

/** Query-options factories for project context (key + fetcher together). */
export const projectContextQueries = {
  listing: (repoId: string) =>
    queryOptions({
      queryKey: ["project-context", repoId] as const,
      queryFn: () => api.get<ContextListing>(`/repos/${repoId}/context`),
    }),
  doc: (repoId: string, path: string) =>
    queryOptions({
      queryKey: ["project-context", repoId, "doc", path] as const,
      queryFn: () => api.get<ContextDocContent>(`/repos/${repoId}/context/doc?path=${encodeURIComponent(path)}`),
    }),
  agent: (agentId: string, repoId: string) =>
    queryOptions({
      queryKey: ["agent-context", agentId, repoId] as const,
      queryFn: () => api.get<AgentContext>(`/agents/${agentId}/context?repo_id=${repoId}`),
    }),
  skill: (skillId: string, repoId: string) =>
    queryOptions({
      queryKey: ["skill-context", skillId, repoId] as const,
      queryFn: () => api.get<SkillContext>(`/skills/${skillId}/context?repo_id=${repoId}`),
    }),
};

export function useContextListing(repoId: string) {
  return useQuery(projectContextQueries.listing(repoId));
}

/** The document text; enabled only once a path is chosen. */
export function useContextDoc(repoId: string, path: string | null) {
  return useQuery({
    ...projectContextQueries.doc(repoId, path ?? ""),
    enabled: path != null && path !== "",
  });
}

/** Rescan the working copy; the response replaces the cached listing. */
export function useRefreshContext(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<ContextListing>(`/repos/${repoId}/context/refresh`),
    onSuccess: (data) => qc.setQueryData(projectContextQueries.listing(repoId).queryKey, data),
  });
}

/** Save the roots; a 422 ApiError (details: index/pattern/reason) goes to the caller. */
export function useSaveContextRoots(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (roots: string[]) => api.put<ContextListing>(`/repos/${repoId}/context/roots`, { roots }),
    onSuccess: (data) => qc.setQueryData(projectContextQueries.listing(repoId).queryKey, data),
  });
}

/** Create/upload one document; 409/413/422 errors reach the caller unchanged. */
export function useCreateContextDoc(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ContextDocCreate) => api.post<ContextDoc>(`/repos/${repoId}/context/docs`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: projectContextQueries.listing(repoId).queryKey }),
  });
}

export function useAgentContext(agentId: string, repoId: string) {
  return useQuery(projectContextQueries.agent(agentId, repoId));
}

export function useSkillContext(skillId: string, repoId: string) {
  return useQuery(projectContextQueries.skill(skillId, repoId));
}

/** Shared optimistic save of an ordered attached-path list (agent or skill). */
function useSetAttached<T extends { attached: { path: string; state: string }[] }>(
  key: QueryKey,
  repoId: string,
  url: string,
  errorMessage: string,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (paths: string[]) => api.put<T>(url, { repo_id: repoId, paths }),
    // Optimistic: the tab reorders / ticks instantly; rolled back on error.
    onMutate: async (paths) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<T>(key);
      if (previous) {
        const known = new Map(previous.attached.map((a) => [a.path, a.state]));
        qc.setQueryData<T>(key, {
          ...previous,
          attached: paths.map((path) => ({ path, state: known.get(path) ?? "ok" })),
        });
      }
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      qc.setQueryData(key, ctx?.previous);
      notify.error(errorMessage);
    },
    onSuccess: (data) => {
      qc.setQueryData(key, data);
      // "Used by N agents · M skills" on the Project Context page.
      qc.invalidateQueries({ queryKey: projectContextQueries.listing(repoId).queryKey });
    },
  });
}

export function useSetAgentContext(agentId: string, repoId: string, errorMessage = "Could not save") {
  return useSetAttached<AgentContext>(
    projectContextQueries.agent(agentId, repoId).queryKey,
    repoId,
    `/agents/${agentId}/context`,
    errorMessage,
  );
}

export function useSetSkillContext(skillId: string, repoId: string, errorMessage = "Could not save") {
  return useSetAttached<SkillContext>(
    projectContextQueries.skill(skillId, repoId).queryKey,
    repoId,
    `/skills/${skillId}/context`,
    errorMessage,
  );
}
