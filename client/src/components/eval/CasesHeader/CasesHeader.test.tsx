import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalCase } from "@devdigest/shared";
import evalRuns from "../../../../messages/en/evalRuns.json";

const mutate = vi.fn();
vi.mock("@/lib/hooks/eval", () => ({
  activeRunIdOf: () => null,
  useOwnerEvalDashboard: () => ({ data: { runs: [], confirmed_cases: 2, owner: { model: "m-1" } } }),
  useStartOwnerRun: () => ({ mutate, reset: vi.fn(), isPending: false, error: null }),
}));
vi.mock("@/components/eval/OwnerEvalOverview", () => ({
  ConfirmRunDialog: (p: { caseCount: number; onConfirm: () => void }) => (
    <button onClick={p.onConfirm}>{`confirm-${p.caseCount}`}</button>
  ),
}));

import { CasesHeader } from "./CasesHeader";

afterEach(cleanup);

const cases = [
  { id: "1", status: "confirmed", last_result: { status: "passed" } },
  { id: "2", status: "confirmed", last_result: null },
  { id: "3", status: "draft", last_result: null },
] as unknown as EvalCase[];

describe("CasesHeader", () => {
  it("renders the passed labels, counts confirmed cases, links to the dashboard and starts an owner run after confirm", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ evalRuns }}>
        <CasesHeader
          ownerKind="skill"
          ownerId="s1"
          cases={cases}
          dashboardHref="/eval/skills/s1"
          labels={{
            title: "Cases",
            passing: (p, t) => `${p} of ${t} ok`,
            runAll: "Go",
            dashboard: "Dash",
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Cases")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 ok")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dash" })).toHaveAttribute("href", "/eval/skills/s1");
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    fireEvent.click(screen.getByText("confirm-2"));
    expect(mutate).toHaveBeenCalledWith({ kind: "skill", id: "s1" }, expect.any(Object));
  });
});
