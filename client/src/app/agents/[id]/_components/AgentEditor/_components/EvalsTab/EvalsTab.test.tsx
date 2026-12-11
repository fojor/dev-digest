import type React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalCase } from "@devdigest/shared";
import agents from "../../../../../../../../messages/en/agents.json";
import evalCases from "../../../../../../../../messages/en/evalCases.json";
import evalRuns from "../../../../../../../../messages/en/evalRuns.json";

const CASE = {
  id: "c1",
  owner_kind: "agent",
  owner_id: "ag1",
  name: "stripe-key-leak",
  status: "confirmed",
  expectations: [{ kind: "must_find", file: "a.ts", start_line: 1, end_line: 1, severity: "CRITICAL", category: "security" }],
  last_result: null,
} as unknown as EvalCase;

vi.mock("@/lib/hooks/eval", () => ({
  useOwnerEvalCases: (kind: string, id: string) => ({ data: kind === "agent" && id === "ag1" ? [CASE] : [] }),
  useStartCaseRun: () => ({ mutateAsync: vi.fn() }),
  useDeleteEvalCase: () => ({ mutateAsync: vi.fn() }),
  activeRunIdOf: () => null,
  useOwnerEvalDashboard: () => ({ data: undefined }),
  useStartOwnerRun: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
}));
// The overview (cards, banner, trend, run-all + cost guard) has its own tests; here only its wiring.
vi.mock("@/components/eval/OwnerEvalOverview", () => ({
  OwnerEvalOverview: (p: {
    ownerKind: string;
    ownerId: string;
    runButton?: boolean;
    header?: React.ReactNode;
    topEnd?: React.ReactNode;
    afterMetrics?: React.ReactNode;
  }) => (
    <div data-testid="overview" data-run-button={String(p.runButton ?? true)}>
      {`${p.ownerKind}:${p.ownerId}`}
      {p.header}
      {p.topEnd}
      {p.afterMetrics}
    </div>
  ),
}));
vi.mock("@/components/eval/EvalCaseModal", () => ({
  EvalCaseModal: (p: { mode: string; evalCase: EvalCase; ownerName?: string; onClose: () => void }) => (
    <div role="dialog" aria-label={`${p.mode}:${p.evalCase.name}`} data-owner-name={p.ownerName}>
      <button onClick={p.onClose}>close-modal</button>
    </div>
  ),
}));

import { EvalsTab } from "./EvalsTab";

afterEach(cleanup);

describe("agent EvalsTab", () => {
  it("shows the agent overview and its cases, and opens a case in the modal (AC-9, AC-15, AC-36)", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ agents, evalCases, evalRuns }}>
        <EvalsTab agentId="ag1" agentName="Security agent" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId("overview")).toHaveTextContent("agent:ag1");
    // screen 05: "Eval metrics" header, cases inside the overview under the cards, no second Run button
    expect(screen.getByTestId("overview")).toHaveAttribute("data-run-button", "false");
    expect(screen.getByText("Eval metrics")).toBeInTheDocument();
    expect(screen.getByTestId("overview")).toContainElement(screen.getByText("stripe-key-leak"));
    expect(screen.getByText("Eval cases")).toBeInTheDocument();
    expect(screen.getByText("0 / 1 passing")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run all evals" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View full dashboard/ })).toHaveAttribute("href", "/eval/agents/ag1");
    expect(screen.getByText("stripe-key-leak")).toBeInTheDocument();
    expect(screen.getByText("CRITICAL · security")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Open/ }));
    expect(screen.getByRole("dialog", { name: "edit:stripe-key-leak" })).toHaveAttribute("data-owner-name", "Security agent");
    fireEvent.click(screen.getByText("close-modal"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
