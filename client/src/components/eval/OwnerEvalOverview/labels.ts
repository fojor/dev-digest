import type { EvalMetricName } from "@devdigest/shared";
import type { MetricCardsLabels } from "../MetricCards";
import type { RegressionBannerLabels } from "../RegressionBanner";
import type { TrendChartLabels } from "../TrendChart";

/** The `eval` namespace translator (`useTranslations("eval")`). */
export type EvalTranslate = (key: string, values?: Record<string, string | number>) => string;

const METRIC_KEY: Record<EvalMetricName, string> = {
  recall: "metrics.recall",
  precision: "metrics.precision",
  grounding_pass_rate: "metrics.citation",
};

/** The shared overview components take translated strings as props; this builds them once per render. */
export function buildEvalLabels(t: EvalTranslate): {
  metrics: MetricCardsLabels;
  banner: RegressionBannerLabels;
  trend: TrendChartLabels;
} {
  const metricName = (m: EvalMetricName) => t(METRIC_KEY[m]);
  return {
    metrics: {
      recall: t("metrics.recall"),
      precision: t("metrics.precision"),
      citation: t("metrics.citation"),
      noComparable: t("metrics.noComparable"),
      deltaLabel: t("metrics.deltaLabel"),
      sparkline: (metric) => t("metrics.sparkline", { metric }),
      invalidCitations: (count) => t("metrics.invalidCitations", { count }),
      passedTitle: t("metrics.passedTitle"),
      errored: (count) => t("metrics.errored", { count }),
      cost: (value) => t("metrics.cost", { value }),
    },
    banner: {
      metricName,
      dropped: (metric, points) => t("banner.dropped", { metric, points }),
      improvedMetric: (metric, points) => t("banner.improvedMetric", { metric, points }),
      newlyFailing: (count) => t("banner.newlyFailing", { count }),
      versions: (head, base) => t("banner.versions", { head, base }),
      improved: (list) => t("banner.improved", { list }),
      compare: t("banner.compare"),
    },
    trend: {
      title: t("trend.title"),
      chartLabel: t("trend.chartLabel"),
      metricName,
      windowGroup: t("window.group"),
      windowOption: (days) => t("window.option", { days }),
      pointLabel: (metric, value, time) => t("trend.pointLabel", { metric, value, time }),
      caseSetChanged: t("trend.caseSetChanged"),
      notComparable: t("trend.notComparable"),
      model: (model) => t("trend.model", { model }),
      config: (version) => t("trend.config", { version }),
      dataset: (label) => t("trend.dataset", { label }),
      cost: (value) => t("trend.cost", { value }),
      trials: (count) => t("trend.trials", { count }),
      emptyTitle: t("trend.emptyTitle"),
      emptyHint: t("trend.emptyHint"),
      runEval: t("trend.runEval"),
    },
  };
}

/** `"Promoted from v3"` (the note an agent promote writes) → `"v3"`; any other note → null (AC-73). */
export function promotedFrom(note: string | null | undefined): string | null {
  const m = /^Promoted from (\S+)$/.exec(note ?? "");
  return m ? m[1]! : null;
}
