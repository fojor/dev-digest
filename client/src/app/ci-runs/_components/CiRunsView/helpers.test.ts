import { describe, expect, it } from "vitest";
import type { CiRunView } from "@devdigest/shared";
import { formatDuration, rowCells, verdictKey, syncNotice } from "./helpers";

const run = (over: Partial<CiRunView> = {}): CiRunView => ({
  id: "1",
  repo: "acme/api",
  pr_number: 3,
  agent_id: "a",
  agent_name: "Reviewer",
  status: "completed",
  verdict: "REQUEST_CHANGES",
  findings: { total: 4, critical: 1, warning: 2, suggestion: 1 },
  cost_usd: 0.0123,
  duration_ms: 65_000,
  ran_at: "2026-12-15T10:00:00Z",
  job_url: "https://github.com/acme/api/actions/runs/1/job/2",
  ...over,
});

describe("rowCells", () => {
  it("formats a completed run", () => {
    expect(rowCells(run())).toEqual({ verdict: "requestChanges", findings: "4", cost: "$0.012", duration: "1m 05s" });
  });

  it("shows — for verdict, findings and cost of failed and cancelled runs (AC39)", () => {
    for (const status of ["failed", "cancelled"] as const) {
      const cells = rowCells(run({ status, verdict: null, findings: null, cost_usd: null }));
      expect(cells).toMatchObject({ verdict: null, findings: "—", cost: "—" });
    }
  });

  it("shows — for an unknown cost (NFR5)", () => {
    expect(rowCells(run({ cost_usd: null })).cost).toBe("—");
  });
});

describe("formatDuration / verdictKey", () => {
  it("formats ms, seconds and minutes", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(420)).toBe("420ms");
    expect(formatDuration(12_340)).toBe("12.3s");
  });

  it("maps verdicts", () => {
    expect(verdictKey("APPROVE")).toBe("approve");
    expect(verdictKey(null)).toBeNull();
  });
});

describe("syncNotice (NFR12)", () => {
  it("keeps the failure reason and the last good sync time", () => {
    expect(syncNotice({ unreachable: true, failure: "permission", up_to: "2026-12-15T09:30:00Z" })).toEqual({
      reasonKey: "permission",
      key: "runs.syncUpTo",
      time: "2026-12-15 09:30",
    });
  });
  it("falls back to unreachable and to 'never fetched'", () => {
    expect(syncNotice({ unreachable: true, failure: null, up_to: null })).toEqual({
      reasonKey: "unreachable",
      key: "runs.syncNever",
      time: null,
    });
  });
});
