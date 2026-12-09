import React from "react";
import { Button, Icon } from "@devdigest/ui";
import type { EvalMetricName, EvalRegression } from "@devdigest/shared";
import { s } from "./styles";

export type RegressionBannerLabels = {
  metricName: (metric: EvalMetricName) => string;
  /** One regressed metric, e.g. "Precision dropped 2 pts". */
  dropped: (metric: string, points: number) => string;
  /** One improved metric, e.g. "Recall +4 pts". */
  improvedMetric: (metric: string, points: number) => string;
  /** e.g. "2 cases newly failing". */
  newlyFailing: (count: number) => string;
  /** e.g. "v7 vs v6". */
  versions: (head: string, base: string) => string;
  improved: (list: string) => string;
  compare: string;
};

type Props = {
  regression: EvalRegression | null;
  /** Config version labels of the two runs (`vN`, `sN`, with `*` when ambiguous). */
  baseVersion: string;
  headVersion: string;
  labels: RegressionBannerLabels;
  onCompare: (baseRunId: string, headRunId: string) => void;
};

const abs = (points: number) => Math.round(Math.abs(points) * 10) / 10;

/** Warning shown when the latest run regressed against the previous comparable one (AC-60, AC-61). */
export function RegressionBanner({ regression, baseVersion, headVersion, labels, onCompare }: Props) {
  if (!regression) return null;
  const { regressed, improved, newly_failing_cases: newly } = regression;
  if (regressed.length === 0 && newly === 0) return null;

  const drops = regressed.map((r) => labels.dropped(labels.metricName(r.metric), abs(r.delta_points)));
  const gains = improved.map((r) => labels.improvedMetric(labels.metricName(r.metric), abs(r.delta_points)));
  const parts = [...drops, ...(newly > 0 ? [labels.newlyFailing(newly)] : [])];

  return (
    <div role="alert" style={s.banner}>
      <Icon.AlertTriangle size={18} style={s.icon} aria-hidden />
      <div style={s.text}>
        <span>
          <span style={s.strong}>{parts.join(" · ")}</span>{" "}
          <span style={s.muted}>{labels.versions(headVersion, baseVersion)}</span>
        </span>
        {gains.length > 0 && <span style={s.muted}>{labels.improved(gains.join(", "))}</span>}
      </div>
      <Button kind="secondary" size="sm" onClick={() => onCompare(regression.base_run_id, regression.head_run_id)}>
        {labels.compare}
      </Button>
    </div>
  );
}
