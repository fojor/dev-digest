import { describe, expect, it } from "vitest";
import type { EvalTrendPoint } from "@devdigest/shared";
import {
  axisRange,
  changeMarkerIndexes,
  pointVersionLabel,
  segmentPath,
  segmentSeries,
  xAt,
  yAt,
} from "./helpers";

const pt = (over: Partial<EvalTrendPoint> = {}): EvalTrendPoint => ({
  run_id: "r",
  started_at: "2026-05-29T09:14:00.000Z",
  recall: 0.8,
  precision: 0.9,
  grounding_pass_rate: 0.95,
  model: "m",
  config_version: 1,
  fingerprint: "f",
  dataset_version: "d1",
  case_count: 10,
  cost_usd: 0.1,
  cost_partial: false,
  trials: 1,
  dataset_changed_from_previous: false,
  ...over,
});

describe("segmentSeries", () => {
  it("keeps an unchanged case set in one segment, oldest first", () => {
    const segs = segmentSeries([pt(), pt(), pt()], "recall");
    expect(segs).toHaveLength(1);
    expect(segs[0]!.map((p) => p.index)).toEqual([0, 1, 2]);
  });

  it("splits where the case set changed (AC-65)", () => {
    const points = [pt(), pt(), pt({ dataset_changed_from_previous: true }), pt()];
    expect(segmentSeries(points, "recall").map((s) => s.map((p) => p.index))).toEqual([
      [0, 1],
      [2, 3],
    ]);
    expect(changeMarkerIndexes(points)).toEqual([2]);
  });

  it("leaves a gap at a null value instead of drawing zero (AC-66)", () => {
    const points = [pt(), pt({ precision: null }), pt()];
    const segs = segmentSeries(points, "precision");
    expect(segs.map((s) => s.map((p) => p.index))).toEqual([[0], [2]]);
    expect(segs.flat().every((p) => p.value > 0)).toBe(true);
    // the other metrics are unaffected
    expect(segmentSeries(points, "recall")).toHaveLength(1);
  });
});

describe("geometry", () => {
  it("places the oldest run at the left and the newest at the right", () => {
    expect(xAt(0, 3)).toBeLessThan(xAt(1, 3));
    expect(xAt(1, 3)).toBeLessThan(xAt(2, 3));
    expect(xAt(0, 1)).toBeGreaterThan(xAt(0, 3));
  });

  it("draws a higher value higher on the chart", () => {
    const range = { min: 0.6, max: 1 };
    expect(yAt(0.9, range)).toBeLessThan(yAt(0.7, range));
  });

  it("widens the axis for values below 0.6", () => {
    expect(axisRange([pt()])).toEqual({ min: 0.6, max: 1 });
    expect(axisRange([pt({ recall: 0.34 })])).toEqual({ min: 0.3, max: 1 });
  });

  it("builds an M…L path", () => {
    const d = segmentPath([{ index: 0, value: 0.7 }, { index: 1, value: 0.9 }], 2, { min: 0.6, max: 1 });
    expect(d).toMatch(/^M[\d.]+ [\d.]+ L[\d.]+ [\d.]+$/);
  });
});

describe("pointVersionLabel", () => {
  it("marks a version shared by different fingerprints", () => {
    const points = [pt({ fingerprint: "a" }), pt({ fingerprint: "b" }), pt({ config_version: 2 })];
    expect(pointVersionLabel(points, 0, "agent")).toBe("v1*");
    expect(pointVersionLabel(points, 2, "skill")).toBe("s2");
  });
});
