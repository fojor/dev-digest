import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { EvalTrendPoint } from "@devdigest/shared";
import { TrendChart, type TrendChartLabels } from "./TrendChart";

const names = { recall: "Recall", precision: "Precision", grounding_pass_rate: "Citation" } as const;
const labels: TrendChartLabels = {
  title: "Metric trend",
  chartLabel: "Metric trend chart",
  metricName: (m) => names[m],
  windowGroup: "Window",
  windowOption: (d) => `${d} days`,
  pointLabel: (m, v, t) => `${m} ${v} at ${t}`,
  caseSetChanged: "Case set changed",
  notComparable: "Different case set from previous run — not directly comparable",
  model: (m) => `Model ${m}`,
  config: (v) => `Config ${v}`,
  dataset: (d) => `Dataset ${d}`,
  cost: (c) => `Cost ${c}`,
  trials: (n) => `${n} trial`,
  emptyTitle: "No eval runs in this period",
  emptyHint: "Run an eval to see the trend",
  runEval: "Run eval",
};

const pt = (id: string, over: Partial<EvalTrendPoint> = {}): EvalTrendPoint => ({
  run_id: id,
  started_at: "2026-05-29T09:14:00.000Z",
  recall: 0.8,
  precision: 0.9,
  grounding_pass_rate: 0.95,
  model: "gpt-4.1",
  config_version: 7,
  fingerprint: "f",
  dataset_version: "d1",
  case_count: 20,
  cost_usd: 0.23,
  cost_partial: true,
  trials: 1,
  dataset_changed_from_previous: false,
  ...over,
});

const renderChart = (points: EvalTrendPoint[], extra: Partial<React.ComponentProps<typeof TrendChart>> = {}) =>
  render(
    <TrendChart
      points={points}
      ownerKind="agent"
      days={30}
      onDaysChange={vi.fn()}
      onRunEval={vi.fn()}
      labels={labels}
      {...extra}
    />,
  );

describe("TrendChart", () => {
  it("draws one point per run per metric, oldest left, and a tooltip on hover and focus (AC-63, AC-64)", () => {
    renderChart([
      pt("r1", { started_at: "2026-05-19T10:08:00.000Z", recall: 0.7 }),
      pt("r2", { started_at: "2026-05-29T09:14:00.000Z", recall: 0.82 }),
    ]);
    const recall = screen.getAllByRole("img", { name: /^Recall/ });
    expect(recall).toHaveLength(2);
    expect(recall[0]).toHaveAttribute("aria-label", "Recall 70% at 2026-05-19 10:08");
    expect(Number(recall[0]!.getAttribute("cx"))).toBeLessThan(Number(recall[1]!.getAttribute("cx")));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.mouseEnter(recall[1]!);
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("2026-05-29 09:14");
    expect(tip).toHaveTextContent("Model gpt-4.1");
    expect(tip).toHaveTextContent("Config v7");
    expect(tip).toHaveTextContent("Dataset d1 (20)");
    expect(tip).toHaveTextContent("Cost ≥ $0.230");
    expect(tip).toHaveTextContent("1 trial");
    expect(tip).toHaveTextContent("Recall: 82%");
    expect(tip).toHaveTextContent("Precision: 90%");
    expect(tip).toHaveTextContent("Citation: 95%");
    fireEvent.mouseLeave(recall[1]!);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    expect(recall[0]).toHaveAttribute("tabindex", "0");
    fireEvent.focus(recall[0]!);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Recall: 70%");
    fireEvent.blur(recall[0]!);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("marks a changed case set and warns in that run's tooltip (AC-65)", () => {
    renderChart([pt("r1"), pt("r2", { dataset_changed_from_previous: true, dataset_version: "d2" })]);
    expect(screen.getByText("Case set changed")).toBeInTheDocument();
    // the line is split at the marker: one path per metric per segment → 6 paths
    expect(document.querySelectorAll("svg path")).toHaveLength(6);

    const second = screen.getAllByRole("img", { name: /^Precision/ })[1]!;
    fireEvent.focus(second);
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "Different case set from previous run — not directly comparable",
    );
  });

  it("shows the empty state with a Run eval action and the hint (AC-67)", () => {
    const onRunEval = vi.fn();
    renderChart([], { onRunEval });
    expect(screen.getByText("No eval runs in this period")).toBeInTheDocument();
    expect(screen.getByText("Run an eval to see the trend")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run eval" }));
    expect(onRunEval).toHaveBeenCalledTimes(1);
  });

  it("lets the parent switch the window (AC-63)", () => {
    const onDaysChange = vi.fn();
    renderChart([pt("r1")], { onDaysChange });
    expect(screen.getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "7 days" }));
    expect(onDaysChange).toHaveBeenCalledWith(7);
  });
});
