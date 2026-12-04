import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AgentContext, ContextListing } from "@devdigest/shared";
import { projectContextQueries, useRefreshContext, useSetAgentContext } from "./project-context";

const REPO = "11111111-1111-1111-1111-111111111111";
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let qc: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={qc}>{children}</QueryClientProvider>
);

const agentKey = projectContextQueries.agent("a1", REPO).queryKey;
const before: AgentContext = {
  repo_id: REPO,
  attached: [
    { path: "docs/a.md", state: "ok" },
    { path: "docs/b.md", state: "ok" },
  ],
  inherited: [],
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
});
afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

describe("project-context hooks", () => {
  it("useSetAgentContext writes the new order optimistically and restores it when the PUT fails", async () => {
    qc.setQueryData(agentKey, before);
    let rejectPut: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise<Response>((res) => (rejectPut = res)));
    const { result } = renderHook(() => useSetAgentContext("a1", REPO, "Could not save"), { wrapper });

    act(() => result.current.mutate(["docs/b.md", "docs/a.md"]));
    await waitFor(() =>
      expect(qc.getQueryData<AgentContext>(agentKey)?.attached.map((a) => a.path)).toEqual(["docs/b.md", "docs/a.md"]),
    );
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/agents/a1/context");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({ repo_id: REPO, paths: ["docs/b.md", "docs/a.md"] });

    rejectPut(json({ error: { code: "x", message: "boom" } }, 500));
    await waitFor(() => expect(qc.getQueryData(agentKey)).toEqual(before));
  });

  it("useRefreshContext replaces the cached listing with the POST response", async () => {
    const listing = (count: number): ContextListing => ({
      repo_id: REPO,
      status: "ready",
      roots: ["**/*.md"],
      roots_default: true,
      scanned_at: "2026-12-04T10:00:00Z",
      docs: Array.from({ length: count }, (_, i) => ({
        path: `docs/${i}.md`,
        folder: "docs",
        type: "docs" as const,
        tokens: 10,
        readable: true,
        uncommitted: false,
        used_by: { agents: 0, skills: 0 },
      })),
    });
    const key = projectContextQueries.listing(REPO).queryKey;
    qc.setQueryData(key, listing(1));
    fetchMock.mockResolvedValueOnce(json(listing(3)));
    const { result } = renderHook(() => useRefreshContext(REPO), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(qc.getQueryData<ContextListing>(key)?.docs).toHaveLength(3);
    expect(String(fetchMock.mock.calls[0]![0])).toContain(`/repos/${REPO}/context/refresh`);
  });
});
