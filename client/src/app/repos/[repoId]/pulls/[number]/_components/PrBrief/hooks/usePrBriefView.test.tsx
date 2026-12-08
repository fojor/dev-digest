/* usePrBriefView: the auto rule is decided once per mount, on the first post-mount result (E22). */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePrBriefView } from "./usePrBriefView";

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }));

const provenance = {
  head_sha: "old1234",
  trigger: "user",
  generated_at: "2026-12-05T10:00:00.000Z",
  provider: "openai",
  model: "gpt-4.1",
  facts_used: [],
  facts_missing: [],
  facts_shortened: [],
  intent_from_earlier_commit: false,
  omitted_files: 0,
  removed_items: 0,
};
const storedBrief = { summary: "S", risks: [], review_focus: [], provenance };
const state = (over: Record<string, unknown> = {}) => ({
  pr_id: "p1",
  head_sha: "new5678",
  brief: storedBrief,
  generating: null,
  auto_eligible: false,
  model_key_configured: true,
  last_failure: null,
  ...over,
});

let qc: QueryClient;
function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

describe("usePrBriefView visibility latch", () => {
  it("AC41: pending GET → hidden; a 500 → hidden with no POST", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    const pending = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    expect(pending.result.current.visible).toBe(false);
    pending.unmount();

    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => new Response("{}", { status: 500, headers: { "content-type": "application/json" } }));
    qc.clear();
    const failed = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(failed.result.current.visible).toBe(false);
    expect(posts()).toHaveLength(0);
  });

  it("AC41: a cached keyed result with the new GET still pending stays hidden", async () => {
    qc.setQueryData(["pr-brief", "p1"], state());
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    const { result } = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.visible).toBe(false);
  });

  it("AC37/AC38: no key → hidden, no POST even when auto_eligible", async () => {
    fetchMock.mockImplementation(async () => json(state({ model_key_configured: false, auto_eligible: true })));
    const { result } = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.visible).toBe(false);
    expect(posts()).toHaveLength(0);
  });

  it("AC39: a remount after the key appears shows the stored brief and failure", async () => {
    const failure = { reason: "timeout", trigger: "user", head_sha: "new5678", at: "2026-12-05T11:00:00.000Z" };
    fetchMock.mockImplementation(async () => json(state({ model_key_configured: false, last_failure: failure })));
    const first = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    await waitFor(() => expect(first.result.current.status).toBe("ready"));
    expect(first.result.current.visible).toBe(false);
    first.unmount();
    fetchMock.mockImplementation(async () => json(state({ last_failure: failure })));
    const second = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    await waitFor(() => expect(second.result.current.visible).toBe(true));
    expect(second.result.current.brief?.summary).toBe("S");
    expect(second.result.current.failureKey).toBe("timeout");
  });

  it("E31: a no_api_key POST answer with model_key_configured false keeps the block visible and shows the error", async () => {
    fetchMock.mockImplementation(async (_url, init) => {
      if (init?.method === "POST") {
        return json(
          state({
            model_key_configured: false,
            last_failure: { reason: "no_api_key", trigger: "user", head_sha: "new5678", at: "2026-12-05T12:00:00.000Z" },
          }),
        );
      }
      return json(state());
    });
    const { result } = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    await waitFor(() => expect(result.current.visible).toBe(true));
    await act(async () => {
      result.current.generate();
    });
    await waitFor(() => expect(result.current.failureKey).toBe("no_api_key"));
    expect(result.current.visible).toBe(true);
  });

  it("AC40/E35: no brief + a stored failure → empty with the failure key", async () => {
    fetchMock.mockImplementation(async () =>
      json(
        state({
          brief: null,
          last_failure: { reason: "provider_error", trigger: "user", head_sha: "new5678", at: "2026-12-05T11:00:00.000Z" },
        }),
      ),
    );
    const { result } = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    await waitFor(() => expect(result.current.visible).toBe(true));
    expect(result.current.status).toBe("empty");
    expect(result.current.failureKey).toBe("provider_error");
  });

  it("E38: old-head brief + an earlier auto no_api_key failure, not eligible → visible, outdated, failure shown, no POST", async () => {
    fetchMock.mockImplementation(async () =>
      json(
        state({
          last_failure: { reason: "no_api_key", trigger: "auto", head_sha: "new5678", at: "2026-12-05T11:00:00.000Z" },
        }),
      ),
    );
    const { result } = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    await waitFor(() => expect(result.current.visible).toBe(true));
    expect(result.current.outdated).toBe(true);
    expect(result.current.failureKey).toBe("no_api_key");
    expect(posts()).toHaveLength(0);
  });
});

describe("usePrBriefView auto rule", () => {
  it("AC20: an eligible first post-mount result fires exactly one auto POST", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    fetchMock.mockImplementation(async (_url, init) => {
      if (init?.method === "POST") {
        await held;
        return json(state({ brief: { ...storedBrief, provenance: { ...provenance, head_sha: "new5678" } } }));
      }
      return json(state({ auto_eligible: true }));
    });
    const { result } = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(posts()[0]![1]!.body as string)).toEqual({ trigger: "auto" });
    // AC32: while the auto run is pending the old brief stays and the status says so.
    await waitFor(() => expect(result.current.status).toBe("auto_regenerating"));
    expect(result.current.brief?.summary).toBe("S");
    await act(async () => {
      release();
      await held;
    });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    // A later eligible refetch must not start a second run.
    fetchMock.mockImplementation(async () => json(state({ auto_eligible: true })));
    await act(() => qc.invalidateQueries({ queryKey: ["pr-brief", "p1"] }));
    expect(posts()).toHaveLength(1);
  });

  it("E22: a not-eligible first result, then an eligible refetch, never fires", async () => {
    fetchMock.mockImplementation(async () => json(state({ auto_eligible: false })));
    const { result } = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    fetchMock.mockImplementation(async () => json(state({ auto_eligible: true })));
    await act(() => qc.invalidateQueries({ queryKey: ["pr-brief", "p1"] }));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(posts()).toHaveLength(0);
  });

  it("AC33: not eligible → no POST; AC34: outdated brief is flagged", async () => {
    fetchMock.mockImplementation(async () => json(state()));
    const { result } = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(posts()).toHaveLength(0);
    expect(result.current.outdated).toBe(true);
  });

  it("AC22: a stored failure is exposed while the previous brief is kept", async () => {
    fetchMock.mockImplementation(async () =>
      json(
        state({
          last_failure: { reason: "timeout", trigger: "auto", head_sha: "new5678", at: "2026-12-05T11:00:00.000Z" },
        }),
      ),
    );
    const { result } = renderHook(() => usePrBriefView("p1", "new5678"), { wrapper });
    await waitFor(() => expect(result.current.failureKey).toBe("timeout"));
    expect(result.current.brief?.summary).toBe("S");
  });
});
