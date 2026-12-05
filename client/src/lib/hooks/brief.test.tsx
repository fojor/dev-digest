/* usePrBrief / useGenerateBrief: cache key, mutation replaces cached data, polling only while generating. */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider, notifyManager } from "@tanstack/react-query";
import { useGenerateBrief, usePrBrief } from "./brief";

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

let qc: QueryClient;
function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const advance = async (ms: number) => {
  await act(() => vi.advanceTimersByTimeAsync(ms));
  await act(() => vi.advanceTimersByTimeAsync(0));
};

const response = (over: Record<string, unknown> = {}) => ({
  pr_id: "p1",
  head_sha: "abc1234",
  brief: null,
  generating: null,
  auto_eligible: false,
  model_key_configured: true,
  last_failure: null,
  ...over,
});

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

describe("usePrBrief", () => {
  it("caches the GET under [pr-brief, id]", async () => {
    fetchMock.mockImplementation(async () => json(response()));
    renderHook(() => usePrBrief("p1"), { wrapper });
    await advance(0);
    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/pulls\/p1\/brief$/);
    expect(qc.getQueryData(["pr-brief", "p1"])).toEqual(response());
  });

  it("polls every 2000ms only while generating", async () => {
    fetchMock
      .mockResolvedValueOnce(json(response({ generating: { trigger: "user", head_sha: "abc1234" } })))
      .mockImplementation(async () => json(response()));
    renderHook(() => usePrBrief("p1"), { wrapper });
    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await advance(2000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await advance(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("is disabled without a prId", async () => {
    renderHook(() => usePrBrief(null), { wrapper });
    await advance(10_000);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("useGenerateBrief", () => {
  it("posts the trigger and replaces the cached data", async () => {
    const stored = response({ brief: { summary: "S" } });
    fetchMock.mockImplementation(async () => json(stored));
    qc.setQueryData(["pr-brief", "p1"], response());
    const { result } = renderHook(() => useGenerateBrief("p1"), { wrapper });
    await act(async () => {
      result.current.mutate("auto");
      await vi.advanceTimersByTimeAsync(0);
    });
    await advance(0);
    const init = fetchMock.mock.calls[0]![1]!;
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ trigger: "auto" });
    expect(qc.getQueryData(["pr-brief", "p1"])).toEqual(stored);
  });
});
