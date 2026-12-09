import React from "react";
import { Icon } from "@devdigest/ui";
import type { EvalMetricName, EvalOwnerDashboard } from "@devdigest/shared";
import { formatDeltaPoints, formatEvalCost, formatMetric, NO_VALUE } from "@/lib/eval-format";
import { Sparkline } from "../Sparkline";
import { s } from "./styles";

export type MetricCardsLabels = {
  recall: string;
  precision: string;
  /** Grounding pass rate, shown as "Citation accuracy". */
  citation: string;
  /** Shown instead of a delta when there is no comparable previous run (AC-36). */
  noComparable: string;
  /** Accessible name of a delta, e.g. "Change vs previous run". */
  deltaLabel: string;
  sparkline: (metric: string) => string;
  invalidCitations: (count: number) => string;
  /** Title of the pass-count card, e.g. "Cases passed". */
  passedTitle: string;
  errored: (count: number) => string;
  cost: (value: string) => string;
};

type Props = {
  latest: EvalOwnerDashboard["latest"];
  deltas: EvalOwnerDashboard["deltas"];
  sparkline: EvalOwnerDashboard["sparkline"];
  labels: MetricCardsLabels;
};

const CARDS: { metric: EvalMetricName; label: keyof MetricCardsLabels; color: string }[] = [
  { metric: "recall", label: "recall", color: "var(--accent)" },
  { metric: "precision", label: "precision", color: "var(--ok)" },
  { metric: "grounding_pass_rate", label: "citation", color: "var(--warn, #f59e0b)" },
];

/** Recall / precision / citation-accuracy cards with deltas and sparklines for one owner's latest run. */
export function MetricCards({ latest, deltas, sparkline, labels }: Props) {
  const metrics = latest?.metrics ?? null;
  return (
    <div>
      <div style={s.row}>
        {CARDS.map(({ metric, label, color }) => {
          const name = labels[label] as string;
          const value = metrics?.[metric] ?? null;
          const delta = deltas?.[metric] ?? null;
          const points = delta == null ? null : delta * 100;
          const up = (points ?? 0) > 0;
          const flat = points === 0 || (points != null && Math.round(points) === 0);
          const DeltaIcon = flat ? Icon.Slash : up ? Icon.ArrowUp : Icon.ArrowDown;
          const deltaColor = flat ? "var(--text-muted)" : up ? "var(--ok)" : "var(--crit)";
          return (
            <section key={metric} style={s.card} aria-label={name}>
              <div style={s.head}>
                <span style={s.label}>{name.toUpperCase()}</span>
                <Sparkline
                  values={sparkline.map((p) => p[metric])}
                  color={color}
                  label={labels.sparkline(name)}
                />
              </div>
              <div style={s.valueRow}>
                <span className="tnum" style={s.value}>
                  {formatMetric(value)}
                </span>
                {points != null ? (
                  <span
                    style={{ ...s.delta, color: deltaColor }}
                    role="img"
                    aria-label={`${labels.deltaLabel}: ${formatDeltaPoints(points)}`}
                  >
                    <DeltaIcon size={12} />
                    {/* The arrow carries the direction, so the visible text is the magnitude ("4pt", screen 05). */}
                    <span className="tnum">{`${Math.abs(Math.round(points))}pt`}</span>
                  </span>
                ) : (
                  <span style={s.hint}>{labels.noComparable}</span>
                )}
              </div>
            </section>
          );
        })}
        {/* Fourth card: the latest run's pass count (screen 05). */}
        <section style={s.card} aria-label={labels.passedTitle}>
          <div style={s.head}>
            <span style={s.label}>{labels.passedTitle.toUpperCase()}</span>
          </div>
          <div style={s.valueRow}>
            <span className="tnum" style={s.value}>
              {metrics ? `${metrics.cases_passed}/${metrics.cases_total}` : NO_VALUE}
            </span>
          </div>
        </section>
      </div>
      {metrics && latest && (
        <div style={s.facts}>
          <span>{labels.invalidCitations(metrics.invalid_citations)}</span>
          <span>{labels.errored(metrics.cases_errored)}</span>
          <span>{labels.cost(formatEvalCost(latest.cost_usd, latest.cost_partial))}</span>
        </div>
      )}
    </div>
  );
}
