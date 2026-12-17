import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { AgentCiView, CiInstallationView, CiRunView } from "@devdigest/shared";
import ci from "../../../../../../../../messages/en/ci.json";
import agents from "../../../../../../../../messages/en/agents.json";

const mocks = vi.hoisted(() => ({ agentCi: vi.fn(), sync: vi.fn(), update: vi.fn() }));

vi.mock("@/lib/hooks/ci", () => ({
  useAgentCi: mocks.agentCi,
  useCiSync: () => ({ mutate: mocks.sync }),
}));
vi.mock("@/lib/hooks/agents", () => ({
  useUpdateAgent: () => ({ mutate: mocks.update, isPending: false, variables: undefined, data: undefined }),
}));
vi.mock("./_components/ExportWizard", () => ({
  ExportWizard: ({ initial }: { initial?: { repoId: string } }) => (
    <div role="dialog" aria-label="wizard">
      {initial ? `prefilled:${initial.repoId}` : "empty"}
    </div>
  ),
}));

import { CiTab } from "./CiTab";

beforeEach(() => {
  mocks.agentCi.mockReset();
  mocks.sync.mockReset();
  mocks.update.mockReset();
});
afterEach(cleanup);

const inst = (over: Partial<CiInstallationView> = {}): CiInstallationView => ({
  id: "i1",
  repo: "acme/payments-api",
  repo_id: "r1",
  target: "gha",
  state: "pr_open",
  exported_version: 3,
  current_version: 3,
  exported_fail_on: "critical",
  replaced_by_agent_name: null,
  pr_url: null,
  last_run: null,
  last_rejection: null,
  choices: { triggers: ["opened"], post_as: "github_review", install_method: "pr", workflow_override: null },
  ...over,
});
const run = (i: number, over: Partial<CiRunView> = {}): CiRunView => ({
  id: `run${i}`,
  repo: "acme/payments-api",
  pr_number: i,
  agent_id: "a1",
  agent_name: "Security Reviewer",
  status: "completed",
  verdict: "APPROVE",
  findings: { total: 0, critical: 0, warning: 0, suggestion: 0 },
  cost_usd: 0.01,
  duration_ms: 1000,
  ran_at: "2026-12-15T10:00:00Z",
  job_url: `https://github.com/acme/payments-api/actions/runs/${i}`,
  ...over,
});
const view = (over: Partial<AgentCiView> = {}): AgentCiView => ({
  agent: { id: "a1", name: "Security Reviewer", version: 3, ci_fail_on: "critical" },
  active_count: 2,
  installations: [inst()],
  recent_runs: [],
  ...over,
});

function renderTab(data: AgentCiView) {
  mocks.agentCi.mockReturnValue({ data, isLoading: false, isError: false });
  render(
    <NextIntlClientProvider locale="en" messages={{ ci, agents }}>
      <CiTab agentId="a1" agentName="Security Reviewer" />
    </NextIntlClientProvider>
  );
}

describe("CiTab", () => {
  it("AC33 / AC17 / AC1 / AC37: heading, badge, rows, and the buttons open the wizard (prefilled for a row)", () => {
    renderTab(view({ installations: [inst(), inst({ id: "i2", repo: "acme/billing", repo_id: "r2", state: "active" })] }));
    expect(screen.getByRole("heading", { name: "CI deployment" })).toBeInTheDocument();
    expect(screen.getByText("Active in 2 repos")).toBeInTheDocument();
    expect(screen.getByText("PR open")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getAllByText("exported v3").length).toBe(2);
    expect(mocks.sync).toHaveBeenCalledWith({ agent_id: "a1" });

    fireEvent.click(screen.getByRole("button", { name: "Add to CI" }));
    expect(screen.getByRole("dialog", { name: "wizard" })).toHaveTextContent("empty");
    cleanup();

    renderTab(view({ installations: [inst({ repo_id: "r9" })] }));
    fireEvent.click(screen.getByRole("button", { name: "Add repository" }));
    expect(screen.getByRole("dialog", { name: "wizard" })).toHaveTextContent("empty");
    cleanup();

    renderTab(view({ installations: [inst({ repo_id: "r9" })] }));
    const row = screen.getByText("acme/payments-api").closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Update CI config" }));
    expect(screen.getByRole("dialog", { name: "wizard" })).toHaveTextContent("prefilled:r9");
  });

  it("AC34 / AC36 / AC42 / AC29: state texts and the rejection line", () => {
    renderTab(
      view({
        installations: [
          inst({ id: "a", state: "pr_closed" }),
          inst({ id: "b", state: "outdated", exported_version: 2, current_version: 3 }),
          inst({ id: "c", state: "replaced", replaced_by_agent_name: "Perf" }),
          inst({ id: "d", state: "manual", last_rejection: { reason: "commit_mismatch", at: "2026-12-15T10:00:00Z" } }),
        ],
      })
    );
    expect(screen.getByText("PR closed")).toBeInTheDocument();
    expect(screen.getByText("Outdated — exported v2, current v3")).toBeInTheDocument();
    expect(screen.getByText("Replaced by Perf")).toBeInTheDocument();
    expect(screen.getByText("Manual — awaiting first run")).toBeInTheDocument();
    expect(screen.getByText("Last result rejected: the result belongs to another commit")).toBeInTheDocument();
  });

  it("AC35: changing Fail CI on updates the agent's ci_fail_on", () => {
    renderTab(view());
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "warning" } });
    expect(mocks.update).toHaveBeenCalledWith({ id: "a1", patch: { ci_fail_on: "warning" } }, expect.anything());
  });

  it("AC38 / UT3: lists the recent runs with 'View job'; names render as plain text", () => {
    const runs = Array.from({ length: 20 }, (_, i) => run(i + 1));
    runs[0] = run(1, { repo: "<img src=x onerror=alert(1)>/x" });
    renderTab(view({ recent_runs: runs }));
    expect(screen.getAllByRole("link", { name: "View job" })).toHaveLength(20);
    expect(screen.getByText("<img src=x onerror=alert(1)>/x")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });
});
