import { describe, expect, it } from "vitest";
import {
  configVersionLabel,
  datasetLabel,
  formatDeltaPoints,
  formatEvalCost,
  formatMetric,
  hasActiveRun,
} from "./eval-format";

const run = (kind: "agent" | "skill", version: number, fingerprint: string) =>
  ({ owner_kind: kind, config_version: version, config: { fingerprint } }) as never;

describe("formatMetric", () => {
  it("renders null as an em dash, never 0% (AC-29/30/31)", () => {
    expect(formatMetric(null)).toBe("—");
    expect(formatMetric(undefined)).toBe("—");
  });
  it("renders a real zero and fractions as percents", () => {
    expect(formatMetric(0)).toBe("0%");
    expect(formatMetric(0.826)).toBe("83%");
  });
});

describe("formatDeltaPoints", () => {
  it("signs the delta", () => {
    expect(formatDeltaPoints(4.6)).toBe("+5");
    expect(formatDeltaPoints(-3)).toBe("-3");
    expect(formatDeltaPoints(0.1)).toBe("0");
    expect(formatDeltaPoints(null)).toBe("—");
  });
});

describe("formatEvalCost", () => {
  it("marks a partial cost with a prefix (AC-35)", () => {
    expect(formatEvalCost(0.014, true)).toBe("≥ $0.014");
    expect(formatEvalCost(0.014, false)).toBe("$0.014");
  });
  it("shows a dash when there is no cost", () => {
    expect(formatEvalCost(null, true)).toBe("—");
  });
});

describe("configVersionLabel", () => {
  it("uses v for agents and s for skills", () => {
    expect(configVersionLabel(run("agent", 3, "a"))).toBe("v3");
    expect(configVersionLabel(run("skill", 2, "a"))).toBe("s2");
  });
  it("adds * when two runs share a version with different fingerprints", () => {
    const a = run("agent", 3, "a");
    const b = run("agent", 3, "b");
    expect(configVersionLabel(a, [a, b])).toBe("v3*");
    expect(configVersionLabel(run("skill", 2, "x"), [run("skill", 2, "y")])).toBe("s2*");
  });
  it("does not add * for identical fingerprints", () => {
    const a = run("agent", 3, "a");
    expect(configVersionLabel(a, [a, run("agent", 3, "a")])).toBe("v3");
  });
});

describe("datasetLabel", () => {
  it("joins version and count", () => {
    expect(datasetLabel("d2", 8)).toBe("d2 (8)");
  });
});

describe("hasActiveRun", () => {
  it("finds an active run in lists and dashboards", () => {
    expect(hasActiveRun([{ status: "completed" }, { status: "running" }])).toBe(true);
    expect(hasActiveRun({ latest: { status: "queued" }, runs: [] })).toBe(true);
    expect(hasActiveRun({ recent_runs: [{ status: "completed" }] })).toBe(false);
    expect(hasActiveRun(undefined)).toBe(false);
  });
});
