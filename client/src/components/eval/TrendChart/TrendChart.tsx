import React from "react";
import { Button, EmptyState } from "@devdigest/ui";
import type { EvalMetricName, EvalOwnerKind, EvalTrendPoint } from "@devdigest/shared";
import { datasetLabel, formatEvalCost, formatMetric } from "@/lib/eval-format";
import {
  GEOMETRY as G,
  TREND_METRICS,
  axisRange,
  axisTicks,
  changeMarkerIndexes,
  formatRunTime,
  pointVersionLabel,
  segmentPath,
  segmentSeries,
  xAt,
  yAt,
} from "./helpers";
import { s } from "./styles";

export const TREND_WINDOWS = [7, 30, 90] as const;

const COLORS: Record<EvalMetricName, string> = {
  recall: "var(--accent)",
  precision: "var(--ok)",
  grounding_pass_rate: "var(--warn, #f59e0b)",
};

export type TrendChartLabels = {
  title: string;
  chartLabel: string;
  metricName: (metric: EvalMetricName) => string;
  windowGroup: string;
  windowOption: (days: number) => string;
  /** Accessible name of a point, e.g. "Recall 82% — 2026-05-29 09:14". */
  pointLabel: (metric: string, value: string, time: string) => string;
  caseSetChanged: string;
  notComparable: string;
  model: (model: string) => string;
  config: (version: string) => string;
  dataset: (label: string) => string;
  cost: (value: string) => string;
  trials: (count: number) => string;
  emptyTitle: string;
  emptyHint: string;
  runEval: string;
};

type Props = {
  points: readonly EvalTrendPoint[];
  ownerKind: EvalOwnerKind;
  days: number;
  onDaysChange: (days: number) => void;
  onRunEval: () => void;
  labels: TrendChartLabels;
};

/** Hand-rolled SVG trend of the three eval metrics, oldest run at the left (AC-63–AC-67). */
export function TrendChart({ points, ownerKind, days, onDaysChange, onRunEval, labels }: Props) {
  const [active, setActive] = React.useState<number | null>(null);
  const count = points.length;
  const range = axisRange(points);
  const markers = changeMarkerIndexes(points);
  const activePoint = active != null ? points[active] : undefined;

  return (
    <section style={s.card} aria-label={labels.title}>
      <div style={s.head}>
        <span style={s.title}>{labels.title.toUpperCase()}</span>
        <div style={s.controls}>
          <ul style={{ ...s.legend, listStyle: "none", margin: 0, padding: 0 }}>
            {TREND_METRICS.map((m) => (
              <li key={m} style={s.legendItem}>
                <span style={{ ...s.swatch, background: COLORS[m] }} aria-hidden />
                {labels.metricName(m)}
              </li>
            ))}
          </ul>
          <div role="group" aria-label={labels.windowGroup} style={s.windows}>
            {TREND_WINDOWS.map((d) => (
              <Button key={d} size="sm" kind="secondary" active={d === days} aria-pressed={d === days} onClick={() => onDaysChange(d)}>
                {labels.windowOption(d)}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {count === 0 ? (
        <EmptyState title={labels.emptyTitle} body={labels.emptyHint} cta={labels.runEval} onCta={onRunEval} />
      ) : (
        <div style={s.plot}>
          <svg viewBox={`0 0 ${G.width} ${G.height}`} style={s.svg} role="group" aria-label={labels.chartLabel}>
            {axisTicks(range).map((t) => (
              <g key={t}>
                <line x1={G.left} x2={G.width - G.right} y1={yAt(t, range)} y2={yAt(t, range)} stroke="var(--border)" strokeWidth={1} />
                <text x={G.left - 8} y={yAt(t, range) + 4} textAnchor="end" fontSize={11} fill="var(--text-muted)">
                  {t.toFixed(1)}
                </text>
              </g>
            ))}
            {markers.map((i) => (
              <g key={`m${i}`} data-testid="case-set-marker">
                <line x1={xAt(i, count)} x2={xAt(i, count)} y1={G.top} y2={G.height - G.bottom} stroke="var(--warn, #f59e0b)" strokeDasharray="4 3" />
                <text x={xAt(i, count) + 4} y={G.top + 10} fontSize={10.5} fill="var(--warn, #f59e0b)">
                  {labels.caseSetChanged}
                </text>
              </g>
            ))}
            {TREND_METRICS.map((m) =>
              segmentSeries(points, m).map((seg) => (
                <path
                  key={`${m}-${seg[0]!.index}`}
                  d={segmentPath(seg, count, range)}
                  fill="none"
                  stroke={COLORS[m]}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )),
            )}
            {TREND_METRICS.map((m) =>
              points.map((p, i) => {
                const v = p[m];
                if (v == null) return null;
                return (
                  <circle
                    key={`${m}-${p.run_id}`}
                    cx={xAt(i, count)}
                    cy={yAt(v, range)}
                    r={4.5}
                    fill={COLORS[m]}
                    stroke="var(--bg-elevated)"
                    strokeWidth={1.5}
                    tabIndex={0}
                    role="img"
                    aria-label={labels.pointLabel(labels.metricName(m), formatMetric(v), formatRunTime(p.started_at))}
                    onMouseEnter={() => setActive(i)}
                    onMouseLeave={() => setActive(null)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    style={{ cursor: "pointer" }}
                  />
                );
              }),
            )}
          </svg>
          {activePoint && active != null && (
            <div
              role="tooltip"
              style={{
                ...s.tooltip,
                left: `${Math.min(70, (xAt(active, count) / G.width) * 100)}%`,
              }}
            >
              <div>
                <strong>{formatRunTime(activePoint.started_at)}</strong>
              </div>
              <div>{labels.model(activePoint.model)}</div>
              <div>{labels.config(pointVersionLabel(points, active, ownerKind))}</div>
              <div>{labels.dataset(datasetLabel(activePoint.dataset_version, activePoint.case_count))}</div>
              <div>{labels.cost(formatEvalCost(activePoint.cost_usd, activePoint.cost_partial))}</div>
              <div>{labels.trials(activePoint.trials)}</div>
              {TREND_METRICS.map((m) => (
                <div key={m}>
                  {labels.metricName(m)}: {formatMetric(activePoint[m])}
                </div>
              ))}
              {activePoint.dataset_changed_from_previous && <div style={s.tooltipWarn}>{labels.notComparable}</div>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
