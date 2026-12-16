import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FindingRecord, MultiAgentAgentRun, MultiAgentRunDetail } from "@devdigest/shared";
import multiAgent from "../../../../../../../../messages/en/multiAgent.json";
import prReview from "../../../../../../../../messages/en/prReview.json";
import runs from "../../../../../../../../messages/en/runs.json";
import evalCases from "../../../../../../../../messages/en/evalCases.json";

let searchString = "";
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  useParams: () => ({ repoId: "r1", runId: "m1" }),
  useSearchParams: () => new URLSearchParams(searchString),
  usePathname: () => "/repos/r1/multi-agent/m1",
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
// The drawer streams SSE and loads traces; a marker shows what the page passes to it.
vi.mock("@/components/run-trace-drawer", () => ({
  default: (p: { runId: string; running?: boolean }) => (
    <div data-testid="trace-drawer" data-run={p.runId} data-running={String(!!p.running)} />
  ),
}));

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onerror: ((ev: Event) => void) | null = null;
  private listeners = new Map<string, Array<(ev: MessageEvent) => void>>();
  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, fn: (ev: MessageEvent) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  close() {}
  emit(type: string, data: string) {
    act(() => {
      for (const fn of this.listeners.get(type) ?? []) fn(new MessageEvent(type, { data }));
    });
  }
}

import { MultiAgentResultsView } from "./MultiAgentResultsView";

const finding = (o: Partial<FindingRecord>): FindingRecord => ({
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded Stripe secret key",
  file: "src/config.ts",
  start_line: 12,
  end_line: 12,
  rationale: "A live key is committed.",
  suggestion: "Move it to an env variable.",
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "rv1",
  accepted_at: null,
  dismissed_at: null,
  ...o,
});

const agent = (o: Partial<MultiAgentAgentRun>): MultiAgentAgentRun => ({
  run_id: "run1",
  agent_id: "a1",
  agent_name: "Security",
  agent_deleted: false,
  status: "done",
  error: null,
  score: 38,
  summary: "Two critical exposures.",
  duration_ms: 8200,
  cost_usd: 0.06,
  findings_count: 1,
  findings: [],
  ...o,
});

function makeDetail(running: boolean): MultiAgentRunDetail {
  const f1 = finding({ id: "f1" });
  const f2 = finding({ id: "f2", title: "Secret in source", rationale: "<script>alert(1)</script> exposed", severity: "WARNING" });
  return {
    id: "m1",
    pr_id: "p1",
    pr_number: 482,
    pr_title: "Add rate limiting",
    ran_at: "2026-12-15T10:00:00.000Z",
    completed_at: running ? null : "2026-12-15T10:00:09.000Z",
    total_duration_ms: running ? null : 9100,
    total_cost_usd: 0.11,
    cost_partial: true,
    comparable: true,
    agents: [
      agent({ run_id: "run1", findings: [f1] }),
      agent({ run_id: "run2", agent_id: "a2", agent_name: "Performance", score: 64, summary: "N+1.", findings: [f2] }),
      agent({ run_id: "run3", agent_id: "a3", agent_name: "Mentor", status: "failed", error: "LLM down", score: null, findings: [], findings_count: null }),
      agent({ run_id: "run4", agent_id: "a4", agent_name: "Architecture", status: "cancelled", score: null, findings: [] }),
      agent({ run_id: "run5", agent_id: "a5", agent_name: "Docs", status: running ? "running" : "done", score: null, findings: [], duration_ms: null }),
    ],
    issues: [
      {
        key: "i1",
        file: "src/config.ts",
        line: 12,
        title: "Hardcoded Stripe secret key",
        severity: "CRITICAL",
        finding_ids: ["f1", "f2"],
        run_ids: ["run1", "run2"],
        conflict: true,
        verdicts: [
          { run_id: "run1", verdict: "CRITICAL" },
          { run_id: "run2", verdict: "WARNING" },
        ],
      },
    ],
  };
}

let detailResponses: MultiAgentRunDetail[] = [];
let detailCalls = 0;
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ multiAgent, prReview, runs, evalCases }}>
        <MultiAgentResultsView />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  searchString = "";
  replace.mockReset();
  detailCalls = 0;
  detailResponses = [makeDetail(true)];
  FakeEventSource.instances = [];
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    if (/\/multi-agent-runs\/m1$/.test(url)) {
      const body = detailResponses[Math.min(detailCalls, detailResponses.length - 1)]!;
      detailCalls += 1;
      return json(body);
    }
    if (/\/eval-cases\/links/.test(url)) return json([]);
    return json({ finding: {} });
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("MultiAgentResultsView — columns", () => {
  it("one column per agent with status, score, time, cost, findings, count and View trace; header with partial; paths are not links (AC17, AC27, AC30, AC39, UT3)", async () => {
    renderView();
    const col = await screen.findByRole("region", { name: "Security" });
    expect(within(col).getByText("Done")).toBeInTheDocument();
    expect(within(col).getByText("38")).toBeInTheDocument();
    expect(within(col).getByText("8.2s")).toBeInTheDocument();
    expect(within(col).getByText("$0.06")).toBeInTheDocument();
    expect(within(col).getByText("Hardcoded Stripe secret key")).toBeInTheDocument();
    expect(within(col).getByText("src/config.ts:12")).toBeInTheDocument();
    expect(within(col).getByText("1 finding")).toBeInTheDocument();
    expect(within(col).getByRole("button", { name: "View trace" })).toBeInTheDocument();
    expect(within(col).getByText("Also found by Performance")).toBeInTheDocument();
    expect(within(col).queryByRole("link")).not.toBeInTheDocument();

    // statuses as text, failure reason shown (E7)
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("LLM down")).toBeInTheDocument();
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByText("Running")).toBeInTheDocument();

    expect(screen.getByText(/#482/)).toBeInTheDocument();
    expect(screen.getByText(/5 agents · parallel · .* total · \$0\.11 \(partial\)/)).toBeInTheDocument();
    expect(screen.getByTestId("agent-columns").style.overflowX).toBe("auto");
  });

  it("a run_done frame refetches the detail and flips Running to Done without a reload (AC17, NFR1)", async () => {
    detailResponses = [makeDetail(true), makeDetail(false)];
    renderView();
    expect(await screen.findByText("Running")).toBeInTheDocument();
    expect(FakeEventSource.instances).toHaveLength(1);
    FakeEventSource.instances[0]!.emit("run_done", JSON.stringify({ run_id: "run5" }));
    await waitFor(() => expect(screen.queryByText("Running")).not.toBeInTheDocument());
    expect(detailCalls).toBe(2);
  });

  it("View trace opens the drawer; a running agent opens on the live log (AC18)", async () => {
    renderView();
    const running = await screen.findByRole("region", { name: "Docs" });
    fireEvent.click(within(running).getByRole("button", { name: "View trace" }));
    expect(screen.getByTestId("trace-drawer")).toHaveAttribute("data-running", "true");
    expect(screen.getByTestId("trace-drawer")).toHaveAttribute("data-run", "run5");

    fireEvent.click(within(screen.getByRole("region", { name: "Security" })).getByRole("button", { name: "View trace" }));
    expect(screen.getByTestId("trace-drawer")).toHaveAttribute("data-running", "false");
  });

  it("view switch writes ?view= to the URL", async () => {
    renderView();
    await screen.findByRole("region", { name: "Security" });
    expect(screen.getByRole("button", { name: "Columns" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Tabs" }));
    expect(replace).toHaveBeenCalledWith("/repos/r1/multi-agent/m1?view=tabs");
  });
});

describe("MultiAgentResultsView — tabs", () => {
  beforeEach(() => {
    searchString = "view=tabs";
    detailResponses = [makeDetail(false)];
  });

  it("All findings is the first tab, agent tabs carry scores; an issue opens each agent's unchanged original (AC21, AC28, AC33, UT1)", async () => {
    renderView();
    const tabButtons = await screen.findAllByRole("button", { name: /^(All findings|Security|Performance)/ });
    expect(tabButtons[0]).toHaveTextContent("All findings");
    expect(screen.getByRole("button", { name: "Security 38" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Performance 64" })).toBeInTheDocument();

    expect(screen.getAllByText("Hardcoded Stripe secret key").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Security", expanded: false }));
    fireEvent.click(screen.getByRole("button", { name: "Performance", expanded: false }));
    // each original keeps its own title / severity / rationale
    expect(screen.getByText("Secret in source")).toBeInTheDocument();
    expect(screen.getByText("A live key is committed.")).toBeInTheDocument();
    // UT1: markup in a rationale is inert text
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
  });

  it("an agent tab shows the summary card and expandable findings with Accept/Dismiss/Turn into eval case, no Learn/Reply; Accept posts once and refetches (AC23, AC28, AC29, AC34)", async () => {
    searchString = "view=tabs&tab=run1";
    renderView();
    expect(await screen.findByText("Two critical exposures.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View trace" })).toBeInTheDocument();
    expect(screen.getByText("Also found by Performance")).toBeInTheDocument();

    const card = document.querySelector<HTMLElement>('[data-finding-id="f1"]')!;
    fireEvent.click(within(card).getByText("Hardcoded Stripe secret key"));
    expect(screen.getByRole("button", { name: /Accept/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Dismiss/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Turn into eval case/ })).toBeInTheDocument();
    expect(screen.queryByText(/Learn/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Reply/)).not.toBeInTheDocument();

    const before = detailCalls;
    fireEvent.click(screen.getByRole("button", { name: /Accept/ }));
    await waitFor(() => expect(detailCalls).toBe(before + 1));
    const posts = fetchMock.mock.calls.filter(([u, i]) => /\/findings\/f1\/accept$/.test(String(u)) && i?.method === "POST");
    expect(posts).toHaveLength(1);
  });
});

describe("MultiAgentResultsView — states", () => {
  it("shows an error state when the run cannot be loaded", async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: { code: "multi_agent_run_not_found", message: "Not found" } }), { status: 404 }),
    );
    renderView();
    expect(await screen.findByText("Couldn't load this multi-agent review")).toBeInTheDocument();
  });
});
