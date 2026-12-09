/* Eval hooks: polling while a run is active (AC-43) and mutation invalidation.
   Fake timers drive the interval — no real waiting. */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider, notifyManager } from "@tanstack/react-query";
import { ApiError } from "../api";
import { activeRunIdOf, useOwnerEvalDashboard, useStartOwnerRun, useOwnerEvalRuns } from "./eval";

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let qc: QueryClient;
function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const advance = async (ms: number) => {
  await act(() => vi.advanceTimersByTimeAsync(ms));
  await act(() => vi.advanceTimersByTimeAsync(0));
};

beforeEach(() => {
  vi.useFakeTimers();
  notifyManager.setScheduler(queueMicrotask);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  notifyManager.setScheduler((cb) => setTimeout(cb, 0));
});

const dash = (status: string) => ({ latest: { id: "r1", status }, runs: [{ id: "r1", status }] });

describe("useOwnerEvalDashboard polling", () => {
  it("polls every 3000ms while a run is running, then stops", async () => {
    fetchMock
      .mockResolvedValueOnce(json(dash("running")))
      .mockResolvedValueOnce(json(dash("running")))
      .mockImplementation(async () => json(dash("completed")));

    const { result } = renderHook(() => useOwnerEvalDashboard("agent", "a1", 30), { wrapper });
    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/agents\/a1\/eval-dashboard\?days=30$/);

    await advance(2999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await advance(3000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.current.data?.latest?.status).toBe("completed");

    await advance(30000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not poll when nothing is active", async () => {
    fetchMock.mockImplementation(async () => json([{ id: "r1", status: "completed" }]));
    renderHook(() => useOwnerEvalRuns("skill", "s1", 7), { wrapper });
    await advance(0);
    await advance(20000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/skills\/s1\/eval-runs\?days=7$/);
  });
});

describe("useStartOwnerRun", () => {
  it("invalidates eval queries on success", async () => {
    fetchMock.mockImplementation(async () => json({ id: "r2", status: "queued" }, 202));
    const spy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useStartOwnerRun(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ kind: "agent", id: "a1" });
    });
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "POST" });
    expect(spy).toHaveBeenCalledWith({ queryKey: ["eval"] });
  });

  it("surfaces active_run_id of a 409 eval_run_active", async () => {
    fetchMock.mockImplementation(async () =>
      json({ error: { code: "eval_run_active", message: "busy", details: { active_run_id: "r9" } } }, 409),
    );
    const { result } = renderHook(() => useStartOwnerRun(), { wrapper });
    let caught: unknown;
    await act(async () => {
      await result.current.mutateAsync({ kind: "agent", id: "a1" }).catch((e) => (caught = e));
    });
    expect(caught).toBeInstanceOf(ApiError);
    expect(activeRunIdOf(caught)).toBe("r9");
    expect(activeRunIdOf(new ApiError("x", 500))).toBeNull();
  });
});
