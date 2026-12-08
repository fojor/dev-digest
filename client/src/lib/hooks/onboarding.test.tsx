import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { OnboardingView } from "@devdigest/shared";
import { onboardingRefetchMs, useGenerateOnboarding } from "./onboarding";

const view = (o: Partial<OnboardingView> & { running?: boolean } = {}): OnboardingView => ({
  repo_full_name: "o/r",
  repo_name: "r",
  readiness: "ready",
  provider: "openrouter",
  latest_indexed_sha: "abc",
  stale: false,
  generation: { status: o.running ? "running" : "idle", trigger: null, started_at: null, failure: null },
  tour: null,
  ...o,
});

describe("onboardingRefetchMs", () => {
  it("polls fast while running, not ready or unknown, slowly when idle", () => {
    expect(onboardingRefetchMs(view({ running: true }))).toBe(2000);
    expect(onboardingRefetchMs(view({ readiness: "not_ready" }))).toBe(2000);
    expect(onboardingRefetchMs(view())).toBe(5000);
    expect(onboardingRefetchMs(undefined)).toBe(2000);
  });
});

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useGenerateOnboarding", () => {
  it("writes the 202 view into the cache", async () => {
    const running = view({ running: true });
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(running), { status: 202, headers: { "content-type": "application/json" } }),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useGenerateOnboarding("r1"), { wrapper });
    await act(async () => {
      result.current.mutate();
    });
    await waitFor(() => expect(qc.getQueryData(["onboarding", "r1"])).toEqual(running));
    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/repos\/r1\/onboarding\/generate$/);
  });
});
