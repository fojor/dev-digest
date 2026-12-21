import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { MultiAgentAgentRun, MultiAgentIssue, MultiAgentRunDetail } from "@devdigest/shared";
import multiAgent from "../../../../../../../../messages/en/multiAgent.json";
import { DisagreementBlock } from "./DisagreementBlock";

afterEach(cleanup);

const agent = (run_id: string, name: string, status: MultiAgentAgentRun["status"] = "done") =>
  ({ run_id, agent_name: name, agent_deleted: false, status }) as MultiAgentAgentRun;
const issue = (key: string, title: string, conflict: boolean, verdicts: MultiAgentIssue["verdicts"]): MultiAgentIssue => ({
  key,
  file: "src/a.ts",
  line: 28,
  title,
  severity: "WARNING",
  finding_ids: [],
  run_ids: [],
  conflict,
  verdicts,
});

function detail(o: Partial<MultiAgentRunDetail>): MultiAgentRunDetail {
  return {
    comparable: true,
    agents: [agent("r1", "Security"), agent("r2", "Mentor"), agent("r3", "Perf", "failed"), agent("r4", "Arch", "cancelled")],
    issues: [
      issue("i1", "Magic number", true, [
        { run_id: "r1", verdict: "did_not_flag" },
        { run_id: "r2", verdict: "SUGGESTION" },
        { run_id: "r3", verdict: "failed" },
        { run_id: "r4", verdict: "cancelled" },
      ]),
      issue("i2", "Same everywhere", false, [
        { run_id: "r1", verdict: "WARNING" },
        { run_id: "r2", verdict: "WARNING" },
      ]),
    ],
    ...o,
  } as MultiAgentRunDetail;
}

const renderBlock = (d: MultiAgentRunDetail) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ multiAgent }}>
      <DisagreementBlock detail={d} />
    </NextIntlClientProvider>,
  );

describe("DisagreementBlock", () => {
  it("one row per issue with a verdict per agent of the run; the toggle keeps only conflicts (AC24, AC25)", () => {
    renderBlock(detail({}));
    expect(screen.getByText("WHERE AGENTS DISAGREE")).toBeInTheDocument();
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    const first = within(rows[0]!);
    expect(first.getByText("Security")).toBeInTheDocument();
    expect(first.getByText("did not flag")).toBeInTheDocument();
    expect(first.getByText("Suggestion")).toBeInTheDocument();
    expect(first.getByText("failed")).toBeInTheDocument();
    expect(first.getByText("cancelled")).toBeInTheDocument();
    expect(first.getByText("src/a.ts:28")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch", { name: "Show only conflicts" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByText("Same everywhere")).not.toBeInTheDocument();
  });

  it("with fewer than two finished agents it says so instead of rows (AC26)", () => {
    renderBlock(detail({ comparable: false }));
    expect(screen.getByText("Needs at least two finished agents to compare")).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });
});
