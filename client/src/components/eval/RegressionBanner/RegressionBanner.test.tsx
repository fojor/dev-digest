import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { EvalRegression } from "@devdigest/shared";
import { RegressionBanner, type RegressionBannerLabels } from "./RegressionBanner";

const names = { recall: "Recall", precision: "Precision", grounding_pass_rate: "Citation" } as const;
const labels: RegressionBannerLabels = {
  metricName: (m) => names[m],
  dropped: (m, p) => `${m} dropped ${p} pts`,
  improvedMetric: (m, p) => `${m} +${p}`,
  newlyFailing: (n) => `${n} newly failing`,
  versions: (head, base) => `${head} vs ${base}`,
  improved: (list) => `Improved: ${list}`,
  compare: "Compare",
};

const regression: EvalRegression = {
  base_run_id: "run-base",
  head_run_id: "run-head",
  newly_failing_cases: 2,
  regressed: [{ metric: "precision", delta_points: -2 }],
  improved: [
    { metric: "recall", delta_points: 4 },
    { metric: "grounding_pass_rate", delta_points: 1 },
  ],
};

describe("RegressionBanner", () => {
  it("lists the drop, newly failing cases, versions and improvements, and opens the compare (AC-60, AC-61)", () => {
    const onCompare = vi.fn();
    render(
      <RegressionBanner regression={regression} baseVersion="v6" headVersion="v7" labels={labels} onCompare={onCompare} />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Precision dropped 2 pts · 2 newly failing");
    expect(alert).toHaveTextContent("v7 vs v6");
    expect(alert).toHaveTextContent("Improved: Recall +4, Citation +1");

    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(onCompare).toHaveBeenCalledWith("run-base", "run-head");
  });

  it("renders nothing when there is no regression (AC-62)", () => {
    const { container } = render(
      <RegressionBanner regression={null} baseVersion="v1" headVersion="v2" labels={labels} onCompare={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
