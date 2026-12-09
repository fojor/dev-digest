import type React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import skills from "../../../../../../../messages/en/skills.json";
import evalCases from "../../../../../../../messages/en/evalCases.json";
import evalRuns from "../../../../../../../messages/en/evalRuns.json";

import type { EvalCase } from "@devdigest/shared";

const CASE = {
  id: "c1",
  owner_kind: "skill",
  owner_id: "s1",
  name: "sql-injection",
  status: "confirmed",
  expectations: [{ kind: "must_find", file: "a.ts", start_line: 1, end_line: 1, severity: "CRITICAL", category: "security" }],
  last_result: null,
} as unknown as EvalCase;
let withCase = false;
const setHost = vi.fn();
let settings: { skill_id: string; host_agent_id: string | null; host_agent_is_default: boolean } | undefined;

vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({
    data: [
      { id: "a1", name: "Security" },
      { id: "a2", name: "Perf" },
    ],
  }),
}));
vi.mock("@/lib/hooks/eval", () => ({
  useOwnerEvalCases: () => ({ data: withCase ? [CASE] : [] }),
  useStartCaseRun: () => ({ mutateAsync: vi.fn() }),
  useDeleteEvalCase: () => ({ mutateAsync: vi.fn() }),
  activeRunIdOf: () => null,
  useOwnerEvalDashboard: () => ({ data: undefined }),
  useStartOwnerRun: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
  useSkillEvalSettings: () => ({ data: settings, isError: false }),
  useSetSkillHostAgent: () => ({ mutate: setHost, isPending: false, isError: false }),
}));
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
  EvalCaseModal: (p: { mode: string; evalCase: EvalCase; ownerName?: string }) => (
    <div role="dialog" aria-label={`${p.mode}:${p.evalCase.name}`} data-owner-name={p.ownerName} />
  ),
}));

import { EvalsTab } from "./EvalsTab";

beforeEach(() => {
  withCase = false;
  setHost.mockReset();
  settings = { skill_id: "s1", host_agent_id: "a1", host_agent_is_default: true };
});
afterEach(cleanup);

const mount = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ skills, evalCases, evalRuns }}>
      <EvalsTab skillId="s1" skillName="SQL review" />
    </NextIntlClientProvider>,
  );

describe("skill EvalsTab", () => {
  it("shows the skill overview + cases and a host picker with the default marked; changing it saves (AC-75, AC-77)", () => {
    mount();
    expect(screen.getByTestId("overview")).toHaveTextContent("skill:s1");
    expect(screen.getByTestId("overview")).toHaveAttribute("data-run-button", "false");
    expect(screen.getByText("Eval metrics")).toBeInTheDocument();
    expect(screen.getByText("Eval cases")).toBeInTheDocument();
    expect(screen.getByText("0 / 0 passing")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run all evals" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View full dashboard/ })).toHaveAttribute("href", "/eval/skills/s1");
    const select = screen.getByRole("combobox", { name: "Host agent" });
    expect(select).toHaveValue("a1");
    expect(screen.getByText("(default)")).toBeInTheDocument();
    fireEvent.change(select, { target: { value: "a2" } });
    expect(setHost).toHaveBeenCalledWith({ skillId: "s1", hostAgentId: "a2" });
  });

  it("opens a case in the edit modal with the skill name as owner prefix", () => {
    withCase = true;
    mount();
    fireEvent.click(screen.getByRole("button", { name: /Open/ }));
    expect(screen.getByRole("dialog", { name: "edit:sql-injection" })).toHaveAttribute("data-owner-name", "SQL review");
  });

  it("asks to pick a host agent when none is set (AC-78)", () => {
    settings = { skill_id: "s1", host_agent_id: null, host_agent_is_default: false };
    mount();
    expect(screen.getAllByText("Pick a host agent").length).toBeGreaterThan(0);
    expect(screen.getByRole("combobox", { name: "Host agent" })).toHaveValue("");
  });
});
