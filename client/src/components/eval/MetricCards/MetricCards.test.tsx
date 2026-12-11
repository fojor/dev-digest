import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { EvalOwnerDashboard } from "@devdigest/shared";
import { MetricCards, type MetricCardsLabels } from "./MetricCards";

const labels: MetricCardsLabels = {
  recall: "Recall",
  precision: "Precision",
  citation: "Citation accuracy",
  noComparable: "No comparable previous run",
  deltaLabel: "Change",
  sparkline: (m) => `${m} trend`,
  invalidCitations: (n) => `${n} invalid citations`,
  passedTitle: "Cases passed",
  errored: (n) => `${n} errored`,
  cost: (v) => `Cost ${v}`,
};

const latest = {
  cost_usd: 0.23,
  cost_partial: true,
  metrics: {
    recall: 0.82,
    precision: null,
    grounding_pass_rate: 0.95,
    invalid_citations: 2,
    cases_passed: 17,
    cases_total: 20,
    cases_errored: 1,
  },
} as unknown as EvalOwnerDashboard["latest"];

const spark = (recall: number | null, precision: number | null) => ({
  run_id: "r",
  recall,
  precision,
  grounding_pass_rate: 0.9,
});

describe("MetricCards", () => {
  it("shows values with deltas and the run facts (AC-36)", () => {
    render(
      <MetricCards
        latest={latest}
        deltas={{ recall: 0.04, precision: null, grounding_pass_rate: -0.01 }}
        sparkline={[spark(0.7, 0.9), spark(0.82, null)]}
        labels={labels}
      />,
    );
    const recall = screen.getByRole("region", { name: "Recall" });
    expect(within(recall).getByText("82%")).toBeInTheDocument();
    expect(within(recall).getByRole("img", { name: "Change: +4" })).toBeInTheDocument();
    // visible text is the magnitude with a "pt" unit; the arrow carries the direction (screen 05)
    expect(within(recall).getByText("4pt")).toBeInTheDocument();
    const citation = screen.getByRole("region", { name: "Citation accuracy" });
    expect(within(citation).getByRole("img", { name: "Change: -1" })).toBeInTheDocument();
    // null precision → em dash, and null delta → the hint
    const precision = screen.getByRole("region", { name: "Precision" });
    expect(within(precision).getByText("—")).toBeInTheDocument();
    expect(within(precision).getByText("No comparable previous run")).toBeInTheDocument();
    expect(screen.getByText("2 invalid citations")).toBeInTheDocument();
    // pass count is a fourth card (screen 05)
    expect(within(screen.getByRole("region", { name: "Cases passed" })).getByText("17/20")).toBeInTheDocument();
    expect(screen.getByText("1 errored")).toBeInTheDocument();
    expect(screen.getByText("Cost ≥ $0.230")).toBeInTheDocument();
  });

  it("renders a sparkline only from the given points (AC-68)", () => {
    const { rerender } = render(
      <MetricCards latest={latest} deltas={null} sparkline={[spark(0.7, null), spark(0.8, null)]} labels={labels} />,
    );
    // precision has only nulls → no sparkline; recall has two points → a path with a move and a line
    expect(screen.queryByRole("img", { name: "Precision trend" })).not.toBeInTheDocument();
    const recall = screen.getByRole("img", { name: "Recall trend" });
    expect(recall.querySelector("path")?.getAttribute("d")).toMatch(/^M.* L/);

    rerender(<MetricCards latest={null} deltas={null} sparkline={[]} labels={labels} />);
    expect(screen.queryByRole("img", { name: "Recall trend" })).not.toBeInTheDocument();
    expect(screen.getAllByText("No comparable previous run")).toHaveLength(3);
  });
});
