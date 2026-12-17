/* Multi-agent hooks: start posts the ticked ids, finding action invalidates the
   detail, the detail query does not poll. */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { multiAgentQueries, useMultiAgentFindingAction, useMultiAgentRun, useStartMultiAgentRun } from "./multi-agent";

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

let qc: QueryClient;
function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
});
afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

describe("multi-agent hooks", () => {
  it("AC4: start posts { agent_ids } to the PR", async () => {
    fetchMock.mockResolvedValue(json({ id: "m1", pr_id: "p1", runs: [] }));
    const { result } = renderHook(() => useStartMultiAgentRun(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ prId: "p1", agentIds: ["a1", "a2"] });
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/pulls\/p1\/multi-agent-runs$/);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ agent_ids: ["a1", "a2"] });
  });

  it("AC34: a finding action invalidates the detail and the PR reviews", async () => {
    fetchMock.mockResolvedValue(json({ finding: {} }));
    qc.setQueryData(["multi-agent-run", "m1"], { seeded: true });
    qc.setQueryData(["reviews", "p1"], { seeded: true });
    qc.setQueryData(["reviews", "p2"], { seeded: true });
    const { result } = renderHook(() => useMultiAgentFindingAction("m1", "p1"), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ findingId: "f1", action: "accept" });
    });
    expect(String(fetchMock.mock.calls[0]![0])).toMatch(/\/findings\/f1\/accept$/);
    expect(qc.getQueryState(["multi-agent-run", "m1"])?.isInvalidated).toBe(true);
    expect(qc.getQueryState(["reviews", "p1"])?.isInvalidated).toBe(true);
    expect(qc.getQueryState(["reviews", "p2"])?.isInvalidated).toBe(false);
  });

  it("useMultiAgentRun sets no polling interval", async () => {
    fetchMock.mockResolvedValue(json({ id: "m1", agents: [] }));
    const { result } = renderHook(() => useMultiAgentRun("m1"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const query = qc.getQueryCache().find({ queryKey: multiAgentQueries.detail("m1").queryKey });
    const opts = query!.options as { refetchInterval?: unknown };
    expect(opts.refetchInterval).toBeUndefined();
  });
});
