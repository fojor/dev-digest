/* ci hooks: runs pagination, zip blob + filename, sync invalidation, install failure details. */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CiInstallRequest, CiRunView } from "@devdigest/shared";
import type { ApiError } from "../api";
import { useCiInstall, useCiRuns, useCiSync, useCiZip } from "./ci";

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let qc: QueryClient;
function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const run = (id: string): CiRunView => ({
  id,
  repo: "acme/api",
  pr_number: 1,
  agent_id: "a1",
  agent_name: "Reviewer",
  status: "completed",
  verdict: "APPROVE",
  findings: { total: 0, critical: 0, warning: 0, suggestion: 0 },
  cost_usd: null,
  duration_ms: 1000,
  ran_at: "2026-12-15T10:00:00Z",
  job_url: null,
});

const request: CiInstallRequest = {
  repo_id: "r1",
  triggers: ["opened"],
  post_as: "github_review",
  confirm_replace: false,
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

describe("useCiRuns", () => {
  it("fetches page 2 with the cursor of page 1", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      return url.includes("cursor=c1")
        ? json({ items: [run("2")], next_cursor: null, sync: { unreachable: false, failure: null, up_to: null } })
        : json({ items: [run("1")], next_cursor: "c1", sync: { unreachable: false, failure: null, up_to: null } });
    });
    const { result } = renderHook(() => useCiRuns(), { wrapper });
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await act(async () => {
      await result.current.fetchNextPage();
    });
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(String(fetchMock.mock.calls[1]![0])).toContain("cursor=c1");
    expect(result.current.hasNextPage).toBe(false);
  });
});

describe("useCiZip", () => {
  it("resolves a blob and the filename from content-disposition", async () => {
    fetchMock.mockResolvedValue(
      new Response("zipbytes", {
        status: 200,
        headers: { "content-type": "application/zip", "content-disposition": 'attachment; filename="devdigest-ci-api.zip"' },
      })
    );
    const { result } = renderHook(() => useCiZip("a1"), { wrapper });
    const out = await act(() => result.current.mutateAsync(request));
    expect(out.filename).toBe("devdigest-ci-api.zip");
    // The blob comes from Node's Response, not from jsdom: on Node 22 jsdom's FileReader rejects it
    // ("not of type 'Blob'"), so read it with its own text(), falling back to FileReader where it has none.
    const text =
      typeof out.blob.text === "function"
        ? await out.blob.text()
        : await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsText(out.blob);
          });
    expect(text).toBe("zipbytes");
  });
});

describe("useCiSync", () => {
  it("invalidates the runs query on success", async () => {
    fetchMock.mockResolvedValue(json({ synced_at: "x", unreachable: false, failure: null, recorded: 0, rejected: 0 }));
    const spy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useCiSync(), { wrapper });
    await act(() => result.current.mutateAsync({}));
    expect(spy).toHaveBeenCalledWith({ queryKey: ["ci"] });
  });
});

describe("useCiInstall", () => {
  it("surfaces ci_install_failed details.reason", async () => {
    fetchMock.mockResolvedValue(
      json({ error: { code: "ci_install_failed", message: "failed", details: { reason: "workflow_permission" } } }, 502)
    );
    const { result } = renderHook(() => useCiInstall("a1"), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(request).catch(() => undefined);
    });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    const err = result.current.error as ApiError;
    expect(err.code).toBe("ci_install_failed");
    expect(err.details).toEqual({ reason: "workflow_permission" });
  });
});
