import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, AgentEstimate } from "@devdigest/shared";
import multiAgent from "../../../../../../../messages/en/multiAgent.json";
import { ApiError } from "@/lib/api";

const push = vi.fn();
let searchString = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useParams: () => ({ repoId: "r1" }),
  useSearchParams: () => new URLSearchParams(searchString),
  usePathname: () => "/repos/r1/multi-agent",
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/repo-context", () => ({ useRepoNotFound: () => false }));

let agents: Agent[] = [];
let estimates: AgentEstimate[] = [];
vi.mock("@/lib/hooks", () => ({
  usePulls: () => ({ data: [{ id: "p1", number: 482, title: "Add rate limiting" }] }),
  useAgents: () => ({ data: agents, isLoading: false }),
}));

const startState: { isPending: boolean; error: Error | null } = { isPending: false, error: null };
const mutate = vi.fn();
vi.mock("@/lib/hooks/multi-agent", () => ({
  useAgentEstimates: () => ({ data: estimates }),
  useStartMultiAgentRun: () => ({ mutate, reset: vi.fn(), ...startState }),
}));

import { ConfigureRunView } from "./ConfigureRunView";

const agent = (id: string, name: string, enabled = true): Agent =>
  ({ id, name, description: `${name} description`, enabled }) as Agent;
const est = (agent_id: string, ms: number | null, cost: number | null): AgentEstimate => ({
  agent_id,
  avg_duration_ms: ms,
  avg_cost_usd: cost,
  sample_size: 3,
});

function renderView() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ multiAgent }}>
      <ConfigureRunView />
    </NextIntlClientProvider>,
  );
}
const runButton = () => screen.getByRole("button", { name: /Run multi-agent review/ });

beforeEach(() => {
  agents = [agent("a1", "Security"), agent("a2", "Performance"), agent("a3", "Architecture", false)];
  estimates = [est("a1", 8200, 0.06), est("a2", 7400, 0.05)];
  searchString = "";
  startState.isPending = false;
  startState.error = null;
  mutate.mockReset();
  push.mockReset();
});
afterEach(cleanup);

describe("ConfigureRunView", () => {
  it("shows the title and both steps; with no PR the empty state shows and Run is disabled (AC6, AC7, AC2)", () => {
    renderView();
    expect(screen.getByRole("heading", { name: "Run a Multi-Agent Review" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Pull request" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Agents to run" })).toBeInTheDocument();
    expect(screen.getByText("Pick a pull request first")).toBeInTheDocument();
    expect(runButton()).toBeDisabled();
  });

  it("with a PR: cards with description and estimates, defaults, Select all, total and run (AC4, AC5, AC8, AC10, AC11, AC12)", () => {
    renderView();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "p1" } });

    expect(screen.getByText("Security description")).toBeInTheDocument();
    expect(screen.getByText("8.2s · $0.06")).toBeInTheDocument();
    expect(screen.getByText("no estimate")).toBeInTheDocument(); // Architecture
    expect(screen.getByText("disabled")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Security/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Architecture/ })).not.toBeChecked();
    // total = slowest time, summed cost
    expect(screen.getByText("≈ 8.2s · $0.11 · parallel fan-out")).toBeInTheDocument();
    expect(runButton()).toHaveTextContent("Run multi-agent review (2)");

    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByRole("checkbox", { name: /Architecture/ })).toBeChecked();
    expect(runButton()).toHaveTextContent("(3)");

    fireEvent.click(screen.getByRole("checkbox", { name: /Security/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Performance/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Architecture/ }));
    expect(runButton()).toBeDisabled(); // 0 ticked (AC2)

    fireEvent.click(screen.getByRole("checkbox", { name: /Performance/ }));
    mutate.mockImplementation((_vars, opts: { onSuccess: (d: { id: string }) => void }) => opts.onSuccess({ id: "m9" }));
    fireEvent.click(runButton());
    expect(mutate.mock.calls[0]![0]).toEqual({ prId: "p1", agentIds: ["a2"] });
    expect(push).toHaveBeenCalledWith("/repos/r1/multi-agent/m9");
  });

  it("disables Run while the start is pending (AC36)", () => {
    searchString = "pr=p1";
    startState.isPending = true;
    renderView();
    expect(runButton()).toBeDisabled();
  });

  it("409 shows the message with a link to the running results (AC37)", () => {
    searchString = "pr=p1";
    startState.error = new ApiError("busy", 409, "multi_agent_run_active", { multi_agent_run_id: "m7" });
    renderView();
    expect(screen.getByText("A multi-agent review is already running for this PR")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open its results" })).toHaveAttribute("href", "/repos/r1/multi-agent/m7");
  });

  it("no agents: link to create one (AC31)", () => {
    agents = [];
    searchString = "pr=p1";
    renderView();
    expect(screen.getByRole("link", { name: "No agents yet — create one" })).toHaveAttribute("href", "/agents");
  });
});
