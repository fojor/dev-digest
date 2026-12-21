import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import {
  activeRunIdFromError,
  clearSelection,
  defaultSelection,
  estimateFor,
  formatSeconds,
  formatUsd,
  multiAgentResultsHref,
  selectAll,
  toggle,
  totalEstimate,
  truncateTitle,
} from "./multi-agent";

const est = (agent_id: string, t: number | null, c: number | null) => ({
  agent_id,
  avg_duration_ms: t,
  avg_cost_usd: c,
  sample_size: 1,
});

describe("selection", () => {
  it("AC5: ticks enabled agents only", () => {
    const s = defaultSelection([
      { id: "a", enabled: true },
      { id: "b", enabled: false },
    ]);
    expect([...s]).toEqual(["a"]);
  });
  it("toggle / clear / selectAll", () => {
    expect([...toggle(new Set(["a"]), "b")]).toEqual(["a", "b"]);
    expect([...toggle(new Set(["a"]), "a")]).toEqual([]);
    expect(clearSelection().size).toBe(0);
    expect([...selectAll([{ id: "a" }, { id: "b" }])]).toEqual(["a", "b"]);
  });
});

describe("estimates", () => {
  it("AC10: unknown agent / missing values give null", () => {
    expect(estimateFor([est("a", 1, 1)], "x")).toBeNull();
    expect(totalEstimate(new Set(["x"]), [est("a", 1000, 0.1)])).toEqual({ timeMs: null, costUsd: null });
    expect(totalEstimate(new Set(["a"]), [est("a", null, null)])).toEqual({ timeMs: null, costUsd: null });
  });
  it("AC11: max time, sum cost, ignoring missing parts", () => {
    const e = [est("a", 8000, 0.05), est("b", 12000, null), est("c", 3000, 0.01)];
    const t = totalEstimate(new Set(["a", "b", "c"]), e);
    expect(t.timeMs).toBe(12000);
    expect(t.costUsd).toBeCloseTo(0.06);
  });
  it("formats", () => {
    expect(formatSeconds(8200)).toBe("8.2s");
    expect(formatUsd(0.06)).toBe("$0.06");
  });
});

describe("activeRunIdFromError (AC37)", () => {
  it("returns the run id of a 409 multi_agent_run_active", () => {
    const err = new ApiError("busy", 409, "multi_agent_run_active", { multi_agent_run_id: "m1" });
    expect(activeRunIdFromError(err)).toBe("m1");
  });
  it("returns null for other errors", () => {
    expect(activeRunIdFromError(new ApiError("x", 500))).toBeNull();
    expect(activeRunIdFromError(new ApiError("x", 409, "other"))).toBeNull();
    expect(activeRunIdFromError(new Error("x"))).toBeNull();
  });
});

describe("misc", () => {
  it("UT2: truncates titles over 200 chars only", () => {
    expect(truncateTitle("a".repeat(200))).toBe("a".repeat(200));
    expect(truncateTitle("a".repeat(201))).toBe(`${"a".repeat(200)}…`);
  });
  it("builds the results href", () => {
    expect(multiAgentResultsHref("r", "m")).toBe("/repos/r/multi-agent/m");
  });
});
