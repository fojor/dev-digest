import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalOwnerCard, EvalWorkspaceDashboard } from "@devdigest/shared";
import { NAV } from "@devdigest/ui";
import { makeRun } from "@/components/eval/test-utils";
import evalDashboard from "../../../../../messages/en/evalDashboard.json";
import { EvalDashboardView } from "./EvalDashboardView";

const hooks = vi.hoisted(() => ({ workspace: vi.fn(), runAll: vi.fn() }));
vi.mock("@/lib/hooks/eval", () => ({ useEvalWorkspace: hooks.workspace, useRunAllAgents: hooks.runAll }));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const card = (over: Partial<EvalOwnerCard> = {}): EvalOwnerCard => {
  const run = makeRun();
  return {
    owner_kind: "agent",
    owner_id: "agent-1",
    name: "Security Reviewer",
    model: "gpt-4.1",
    last_run: run,
    last_completed: run,
    sparkline: [{ run_id: "r1", recall: 0.7, precision: 0.8, grounding_pass_rate: 0.9 }],
    ...over,
  };
};

const workspace = (over: Partial<EvalWorkspaceDashboard> = {}): EvalWorkspaceDashboard => ({
  agents: [card()],
  skills: [
    card({
      owner_kind: "skill",
      owner_id: "skill-1",
      name: "SQL safety",
      model: "gpt-4o",
      last_run: makeRun({ owner_kind: "skill", config_version: 3 }),
    }),
  ],
  recent_runs: Array.from({ length: 25 }, (_, i) =>
    makeRun({ id: `r${i}`, owner_name: i === 0 ? "SQL safety" : "Security Reviewer", owner_kind: i === 0 ? "skill" : "agent" }),
  ),
  ...over,
});

const runAllMutation = (over: Record<string, unknown> = {}) => ({
  mutate: vi.fn(),
  isPending: false,
  isError: false,
  error: null,
  data: undefined,
  ...over,
});

beforeEach(() => {
  hooks.workspace.mockReturnValue({ data: workspace(), isError: false, refetch: vi.fn() });
  hooks.runAll.mockReturnValue(runAllMutation());
});
afterEach(cleanup);

const mount = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ evalDashboard }}>
      <EvalDashboardView />
    </NextIntlClientProvider>,
  );

describe("EvalDashboardView", () => {
  it("lists Eval Dashboard under SKILLS LAB in the sidebar (AC-41)", () => {
    const lab = NAV.find((g) => g.section === "SKILLS LAB")!;
    expect(lab.items.map((i) => i.href)).toContain("/eval");
    expect(lab.items.find((i) => i.href === "/eval")?.label).toBe("Eval Dashboard");
  });

  it("shows agent cards linking to the agent page and the recent runs table capped at 20 (AC-42)", () => {
    mount();
    const link = screen.getByRole("link", { name: "Open eval results for Security Reviewer" });
    expect(link).toHaveAttribute("href", "/eval/agents/agent-1");
    expect(within(link).getByText("gpt-4.1")).toBeInTheDocument();
    expect(within(link).getByText("82%")).toBeInTheDocument();
    expect(screen.getByText(/Last run v7 · 2026-05-29 09:14 · 17\/20 pass/)).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(21); // header + 20
  });

  it("shows a Skills section with a skill label in the runs table (AC-80)", () => {
    mount();
    expect(screen.getByRole("heading", { name: "Skills" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open eval results for SQL safety" })).toHaveAttribute(
      "href",
      "/eval/skills/skill-1",
    );
    expect(within(screen.getByRole("table")).getAllByText("skill")).toHaveLength(1);
  });

  it("shows the started / skipped summary after Run all agents (AC-24)", () => {
    const mutate = vi.fn();
    hooks.runAll.mockReturnValue(
      runAllMutation({
        mutate,
        data: {
          started: [{ agent_id: "a1", agent_name: "Security Reviewer", run_id: "r9" }],
          skipped: [{ agent_id: "a2", agent_name: "Custom Mentor", reason: "no_confirmed_cases" }],
        },
      }),
    );
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Run all agents" }));
    expect(mutate).toHaveBeenCalled();
    expect(screen.getByText("1 run started · 1 agent skipped")).toBeInTheDocument();
    expect(screen.getByText("Custom Mentor: no confirmed cases")).toBeInTheDocument();
  });

  it("re-renders with the status the polling hook returns (AC-43)", () => {
    const view = mount();
    const running = makeRun({ id: "rx", status: "running", metrics: null, progress: { done: 3, total: 20 } });
    hooks.workspace.mockReturnValue({ data: workspace({ recent_runs: [running] }), isError: false, refetch: vi.fn() });
    view.rerender(
      <NextIntlClientProvider locale="en" messages={{ evalDashboard }}>
        <EvalDashboardView />
      </NextIntlClientProvider>,
    );
    expect(within(screen.getByRole("table")).getByText("Running")).toBeInTheDocument();
  });
});
