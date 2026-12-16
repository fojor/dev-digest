import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import messages from "../../../../../../../../messages/en/prReview.json";
import { ApiError } from "@/lib/api";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useParams: () => ({ repoId: "repo1" }),
}));

let agents: Array<{ id: string; name: string; model: string; enabled: boolean }> = [];
vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({ data: agents }),
}));

const mutateAsync = vi.fn();
let pending = false;
vi.mock("@/lib/hooks/multi-agent", () => ({
  useAgentEstimates: () => ({
    data: [{ agent_id: "a1", avg_duration_ms: 6000, avg_cost_usd: 0.01, sample_size: 3 }],
  }),
  useStartMultiAgentRun: () => ({ mutateAsync, isPending: pending }),
}));

import { RunReviewDropdown } from "./RunReviewDropdown";

beforeEach(() => {
  push.mockReset();
  mutateAsync.mockReset();
  pending = false;
  agents = [
    { id: "a1", name: "Security", model: "gpt-4.1", enabled: true },
    { id: "a2", name: "Perf", model: "gpt-4.1", enabled: false },
  ];
});
afterEach(cleanup);

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const open = () => fireEvent.click(screen.getByRole("button", { name: /Run Review/ }));
const runButton = () => screen.getByRole("button", { name: /Run multi-agent review/ });

describe("RunReviewDropdown picker", () => {
  it("lists agents with estimates, ticks enabled ones only, and Clear disables the run button", () => {
    renderWithIntl(<RunReviewDropdown prId="pr1" />);
    open();
    expect(screen.getByText("PICK AGENTS TO RUN")).toBeInTheDocument();
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toHaveAttribute("aria-checked", "true");
    expect(boxes[1]).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("~6.0s")).toBeInTheDocument();
    expect(screen.getByText("no estimate")).toBeInTheDocument();
    expect(screen.getByText("disabled")).toBeInTheDocument();
    expect(runButton()).toHaveTextContent("(1)");
    expect(screen.getByRole("link", { name: /Configure agents/ })).toHaveAttribute("href", "/agents");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getAllByRole("checkbox").every((b) => b.getAttribute("aria-checked") === "false")).toBe(true);
    expect(runButton()).toBeDisabled();
  });

  it("posts only the ticked ids and opens the results page", async () => {
    mutateAsync.mockResolvedValue({ id: "m1", pr_id: "pr1", runs: [{ run_id: "r1" }] });
    const onRunsStarted = vi.fn();
    renderWithIntl(<RunReviewDropdown prId="pr1" onRunsStarted={onRunsStarted} />);
    open();
    fireEvent.click(screen.getAllByRole("checkbox")[1] as HTMLElement);
    fireEvent.click(runButton());
    await waitFor(() => expect(push).toHaveBeenCalledWith("/repos/repo1/multi-agent/m1"));
    expect(mutateAsync).toHaveBeenCalledWith({ prId: "pr1", agentIds: ["a1", "a2"] });
    expect(onRunsStarted).toHaveBeenCalledWith(["r1"]);
  });

  it("disables the run button while the start request is pending", () => {
    const client = new QueryClient();
    const ui = () => (
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
          <RunReviewDropdown prId="pr1" />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    const { rerender } = render(ui());
    open();
    expect(runButton()).toBeEnabled();
    pending = true;
    rerender(ui());
    expect(runButton()).toBeDisabled();
  });

  it("shows a message and a link to the active run on a 409", async () => {
    mutateAsync.mockRejectedValue(
      new ApiError("active", 409, "multi_agent_run_active", { multi_agent_run_id: "m9" }),
    );
    renderWithIntl(<RunReviewDropdown prId="pr1" />);
    open();
    fireEvent.click(runButton());
    expect(await screen.findByText(/already running for this PR/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open its results" })).toHaveAttribute(
      "href",
      "/repos/repo1/multi-agent/m9",
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("links to /agents when there are no agents and keeps the merged warning", () => {
    agents = [];
    renderWithIntl(<RunReviewDropdown prId="pr1" warnMerged />);
    open();
    expect(screen.getByRole("link", { name: /No agents yet/ })).toHaveAttribute("href", "/agents");
    expect(screen.getByText(/Already merged/)).toBeInTheDocument();
    expect(runButton()).toBeDisabled();
  });

  it("closes on Escape", () => {
    renderWithIntl(<RunReviewDropdown prId="pr1" />);
    open();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("PICK AGENTS TO RUN")).not.toBeInTheDocument();
  });
});
