/** Pure geometry and series rules for the eval trend chart. No React. */
import type { EvalMetricName, EvalOwnerKind, EvalTrendPoint } from "@devdigest/shared";

export const TREND_METRICS: readonly EvalMetricName[] = ["recall", "precision", "grounding_pass_rate"];

/** A drawable point: its position in the run list and its value. */
export type SeriesPoint = { index: number; value: number };

export type Geometry = {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
};

export const GEOMETRY: Geometry = { width: 800, height: 260, left: 36, right: 14, top: 14, bottom: 22 };

/**
 * Splits one metric's series into continuous segments. A segment ends before a run whose case
 * set changed from the previous run (AC-65) and at every null value, which is a gap, never a
 * zero (AC-66). Index 0 is the oldest run.
 */
export function segmentSeries(points: readonly EvalTrendPoint[], metric: EvalMetricName): SeriesPoint[][] {
  const segments: SeriesPoint[][] = [];
  let current: SeriesPoint[] = [];
  const flush = () => {
    if (current.length > 0) segments.push(current);
    current = [];
  };
  points.forEach((p, index) => {
    if (p.dataset_changed_from_previous) flush();
    const value = p[metric];
    if (value == null) {
      flush();
      return;
    }
    current.push({ index, value });
  });
  flush();
  return segments;
}

/** Indexes of runs whose case set differs from the previous run's. */
export function changeMarkerIndexes(points: readonly EvalTrendPoint[]): number[] {
  const out: number[] = [];
  points.forEach((p, i) => {
    if (p.dataset_changed_from_previous) out.push(i);
  });
  return out;
}

/** Y axis range: 0.6–1.0 by default, widened downwards (to a tenth) so low values never clip. */
export function axisRange(points: readonly EvalTrendPoint[]): { min: number; max: number } {
  let min = 0.6;
  for (const p of points) {
    for (const m of TREND_METRICS) {
      const v = p[m];
      if (v != null && v < min) min = Math.floor(v * 10) / 10;
    }
  }
  return { min, max: 1 };
}

export function axisTicks(range: { min: number; max: number }): number[] {
  const ticks: number[] = [];
  for (let v = range.min; v <= range.max + 1e-9; v += 0.1) ticks.push(Math.round(v * 10) / 10);
  return ticks;
}

/** X of run `index` among `count` runs, oldest at the left. */
export function xAt(index: number, count: number, g: Geometry = GEOMETRY): number {
  const inner = g.width - g.left - g.right;
  return count <= 1 ? g.left + inner / 2 : g.left + (index / (count - 1)) * inner;
}

export function yAt(value: number, range: { min: number; max: number }, g: Geometry = GEOMETRY): number {
  const inner = g.height - g.top - g.bottom;
  const clamped = Math.min(range.max, Math.max(range.min, value));
  return g.top + (1 - (clamped - range.min) / (range.max - range.min)) * inner;
}

/** SVG path of one segment. */
export function segmentPath(
  segment: readonly SeriesPoint[],
  count: number,
  range: { min: number; max: number },
  g: Geometry = GEOMETRY,
): string {
  return segment
    .map((p, i) => `${i === 0 ? "M" : "L"}${xAt(p.index, count, g).toFixed(1)} ${yAt(p.value, range, g).toFixed(1)}`)
    .join(" ");
}

/** `vN` / `sN` for a trend point; `*` when another point has the same version but another fingerprint. */
export function pointVersionLabel(
  points: readonly EvalTrendPoint[],
  index: number,
  ownerKind: EvalOwnerKind,
): string {
  const p = points[index]!;
  const ambiguous = points.some((o) => o.config_version === p.config_version && o.fingerprint !== p.fingerprint);
  return `${ownerKind === "skill" ? "s" : "v"}${p.config_version}${ambiguous ? "*" : ""}`;
}

/** Deterministic "YYYY-MM-DD HH:mm" (UTC) of an ISO timestamp. */
export function formatRunTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(0, 16).replace("T", " ");
}
