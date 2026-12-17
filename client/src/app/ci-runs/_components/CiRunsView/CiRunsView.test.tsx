import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { CiRunView, CiRunsPage } from "@devdigest/shared";
import ci from "../../../../../messages/en/ci.json";
import { CiRunsView } from "./CiRunsView";

const hooks = vi.hoisted(() => ({ runs: vi.fn(), sync: vi.fn() }));
vi.mock("@/lib/hooks/ci", () => ({ useCiRuns: hooks.runs, useCiSync: hooks.sync }));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const run = (over: Partial<CiRunView> = {}): CiRunView => ({
  id: "r1",
  repo: "acme/payments-api",
  pr_number: 42,
  agent_id: "a1",
  agent_name: "Security Reviewer",
  status: "completed",
  verdict: "APPROVE",
  findings: { total: 2, critical: 0, warning: 1, suggestion: 1 },
  cost_usd: 0.0123,
  duration_ms: 12_000,
  ran_at: "2026-12-15T10:00:00Z",
  job_url: "https://github.com/acme/payments-api/actions/runs/9/job/1",
  ...over,
});

const page = (items: CiRunView[], over: Partial<CiRunsPage> = {}): CiRunsPage => ({
  items,
  next_cursor: null,
  sync: { unreachable: false, failure: null, up_to: null },
  ...over,
});

const runsResult = (pages: CiRunsPage[], over: Record<string, unknown> = {}) => ({
  data: { pages },
  isLoading: false,
  isError: false,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
  ...over,
});

let syncMutate: ReturnType<typeof vi.fn>;

beforeEach(() => {
  syncMutate = vi.fn();
  hooks.sync.mockReturnValue({ mutate: syncMutate, isPending: false });
  hooks.runs.mockReturnValue(runsResult([page([run()])]));
});
afterEach(cleanup);

const mount = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ ci }}>
      <CiRunsView />
    </NextIntlClientProvider>,
  );

describe("CiRunsView", () => {
  it("renders the columns and a View job link (AC31)", () => {
    mount();
    const table = screen.getByRole("table");
    for (const name of ["Repository", "Pull request", "Agent", "Verdict", "Findings", "Cost", "Duration", "Status"]) {
      expect(within(table).getByRole("columnheader", { name })).toBeInTheDocument();
    }
    const link = screen.getByRole("link", { name: "View job" });
    expect(link).toHaveAttribute("href", "https://github.com/acme/payments-api/actions/runs/9/job/1");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("$0.012")).toBeInTheDocument();
  });

  it("shows the empty state texts (AC32)", () => {
    hooks.runs.mockReturnValue(runsResult([page([])]));
    mount();
    expect(screen.getByText("No CI runs yet")).toBeInTheDocument();
    expect(screen.getByText("Once you export an agent to CI, every automated review shows up here.")).toBeInTheDocument();
  });

  it("shows Failed and Cancelled runs with — cells (AC39)", () => {
    hooks.runs.mockReturnValue(
      runsResult([
        page([
          run({ id: "f", status: "failed", verdict: null, findings: null, cost_usd: null }),
          run({ id: "c", status: "cancelled", verdict: null, findings: null, cost_usd: null, job_url: null }),
        ]),
      ]),
    );
    mount();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(6);
  });

  it("loads the next page on Load more (NFR6)", () => {
    const fetchNextPage = vi.fn();
    hooks.runs.mockReturnValue(runsResult([page([run()], { next_cursor: "c" })], { hasNextPage: true, fetchNextPage }));
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(fetchNextPage).toHaveBeenCalled();
  });

  it("shows the unreachable notice with the time of the last sync (NFR12)", () => {
    hooks.runs.mockReturnValue(
      runsResult([page([run()], { sync: { unreachable: true, failure: "unreachable", up_to: "2026-12-15T09:30:00Z" } })]),
    );
    mount();
    expect(screen.getByText("Could not reach GitHub — showing runs up to 2026-12-15 09:30")).toBeInTheDocument();
  });

  // Regression: a 403 (token without Actions: Read) was shown as "Could not reach GitHub".
  it("names a permission failure instead of 'Could not reach GitHub' (NFR12)", () => {
    hooks.runs.mockReturnValue(
      runsResult([page([run()], { sync: { unreachable: true, failure: "permission", up_to: null } })]),
    );
    mount();
    expect(
      screen.getByText(
        "GitHub refused access: the token needs Actions: Read on the installed repositories — no runs have been fetched yet",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Could not reach GitHub/)).not.toBeInTheDocument();
  });

  it("syncs on mount and again on Refresh (NFR4)", () => {
    mount();
    expect(syncMutate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(syncMutate).toHaveBeenCalledTimes(2);
    expect(syncMutate).toHaveBeenLastCalledWith({});
  });

  it("renders an agent name with markup as text (UT3, UT5)", () => {
    const evil = "<img src=x onerror=alert(1)>";
    hooks.runs.mockReturnValue(runsResult([page([run({ agent_name: evil })])]));
    const { container } = mount();
    expect(screen.getByText(evil)).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });
});
