/* useMultiAgentLiveStatus — one multiplexed SSE stream per run. */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider, notifyManager } from "@tanstack/react-query";
import type { MultiAgentRunDetail } from "@devdigest/shared";
import { API_BASE } from "../api";
import { useMultiAgentLiveStatus } from "./multi-agent";

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  url: string;
  closed = false;
  onerror: ((ev: Event) => void) | null = null;
  private listeners = new Map<string, Array<(ev: MessageEvent) => void>>();
  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, fn: (ev: MessageEvent) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  close() {
    this.closed = true;
  }
  emit(data: string, type = "run_done") {
    const ev = new MessageEvent(type, { data });
    act(() => {
      for (const fn of this.listeners.get(type) ?? []) fn(ev);
    });
  }
  fail() {
    act(() => this.onerror?.(new Event("error")));
  }
}

const agent = (i: number, status: "running" | "done") =>
  ({ run_id: `r${i}`, status }) as unknown as MultiAgentRunDetail["agents"][number];
const detailOf = (statuses: Array<"running" | "done">) =>
  ({ id: "m1", agents: statuses.map((s, i) => agent(i, s)) }) as unknown as MultiAgentRunDetail;

let qc: QueryClient;
function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  notifyManager.setScheduler(queueMicrotask);
  vi.useFakeTimers();
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  qc.clear();
});

describe("useMultiAgentLiveStatus", () => {
  it("opens exactly one source for many running members (E17)", () => {
    const many = detailOf(Array.from({ length: 12 }, () => "running" as const));
    renderHook(() => useMultiAgentLiveStatus("m1", many), { wrapper });
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(FakeEventSource.instances[0]!.url).toBe(`${API_BASE}/multi-agent-runs/m1/events`);
  });

  it("opens no source when nothing is running or detail is missing", () => {
    renderHook(() => useMultiAgentLiveStatus("m1", detailOf(["done", "done"])), { wrapper });
    renderHook(() => useMultiAgentLiveStatus("m1", undefined), { wrapper });
    expect(FakeEventSource.instances).toHaveLength(0);
  });

  it("a run_done frame invalidates the detail; a malformed frame is ignored", () => {
    const spy = vi.spyOn(qc, "invalidateQueries");
    renderHook(() => useMultiAgentLiveStatus("m1", detailOf(["running", "running", "running"])), { wrapper });
    const es = FakeEventSource.instances[0]!;
    es.emit("garbage");
    es.emit(JSON.stringify({ nope: 1 }));
    expect(spy).not.toHaveBeenCalled();
    es.emit(JSON.stringify({ run_id: "r0" }));
    expect(spy).toHaveBeenCalledWith({ queryKey: ["multi-agent-run", "m1"] });
  });

  it("closes on unmount and when no member runs any more", () => {
    const { rerender, unmount } = renderHook(
      ({ d }: { d: MultiAgentRunDetail }) => useMultiAgentLiveStatus("m1", d),
      { wrapper, initialProps: { d: detailOf(["running"]) } },
    );
    const es = FakeEventSource.instances[0]!;
    rerender({ d: detailOf(["done"]) });
    expect(es.closed).toBe(true);

    const second = renderHook(() => useMultiAgentLiveStatus("m1", detailOf(["running"])), { wrapper });
    const es2 = FakeEventSource.instances[1]!;
    second.unmount();
    expect(es2.closed).toBe(true);
    unmount();
  });

  it("E7: on stream end it invalidates and reopens after 1 s, at most 3 times", () => {
    const spy = vi.spyOn(qc, "invalidateQueries");
    renderHook(() => useMultiAgentLiveStatus("m1", detailOf(["running"])), { wrapper });
    for (let i = 0; i < 3; i++) {
      FakeEventSource.instances[i]!.fail();
      expect(FakeEventSource.instances).toHaveLength(i + 1);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(FakeEventSource.instances).toHaveLength(i + 2);
    }
    FakeEventSource.instances[3]!.fail();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(FakeEventSource.instances).toHaveLength(4);
    expect(spy).toHaveBeenCalledTimes(4);
  });
});
