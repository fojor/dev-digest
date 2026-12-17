import { describe, it, expect } from "vitest";
import type { AgentEstimate, PrMeta } from "@devdigest/shared";
import { canRun, estimateText, prOptions, totalParts } from "./helpers";

const est = (o: Partial<AgentEstimate>): AgentEstimate => ({
  agent_id: "a1",
  avg_duration_ms: null,
  avg_cost_usd: null,
  sample_size: 1,
  ...o,
});

describe("configure helpers", () => {
  it("prOptions: placeholder first, PRs without a row id skipped, long title cut (UT2)", () => {
    const pulls = [
      { id: "p1", number: 7, title: "x".repeat(201) },
      { id: null, number: 8, title: "no row" },
    ] as unknown as PrMeta[];
    const opts = prOptions(pulls, "Select");
    expect(opts[0]).toEqual({ value: "", label: "Select" });
    expect(opts).toHaveLength(2);
    expect(opts[1]!.label).toBe(`#7 · ${"x".repeat(200)}…`);
  });

  it("estimateText: both, one, none (AC10)", () => {
    expect(estimateText(est({ avg_duration_ms: 8200, avg_cost_usd: 0.06 }), "none")).toBe("8.2s · $0.06");
    expect(estimateText(est({ avg_duration_ms: 8200 }), "none")).toBe("8.2s · none");
    expect(estimateText(est({ avg_cost_usd: 0.06 }), "none")).toBe("none · $0.06");
    expect(estimateText(null, "none")).toBe("none");
  });

  it("totalParts: unknown part reads as no estimate", () => {
    expect(totalParts({ timeMs: 9100, costUsd: 0.2 }, "none")).toEqual({ time: "9.1s", cost: "$0.20" });
    expect(totalParts({ timeMs: null, costUsd: 0.2 }, "none")).toEqual({ time: "none", cost: "$0.20" });
  });

  it("canRun: needs a PR, an agent and no pending start", () => {
    expect(canRun({ prId: "p1", count: 1, pending: false })).toBe(true);
    expect(canRun({ prId: "", count: 1, pending: false })).toBe(false);
    expect(canRun({ prId: "p1", count: 0, pending: false })).toBe(false);
    expect(canRun({ prId: "p1", count: 1, pending: true })).toBe(false);
  });
});
