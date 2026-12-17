import { describe, it, expect } from "vitest";
import type { MultiAgentAgentRun, MultiAgentRunDetail } from "@devdigest/shared";
import { agentLabel, alsoFoundBy, headerTime, issueEntries, parseTab, parseView } from "./helpers";

const finding = (id: string) => ({ id }) as unknown as MultiAgentAgentRun["findings"][number];
const run = (run_id: string, name: string, ids: string[], o: Partial<MultiAgentAgentRun> = {}): MultiAgentAgentRun =>
  ({ run_id, agent_name: name, agent_deleted: false, status: "done", findings: ids.map(finding), ...o }) as MultiAgentAgentRun;

const detail = (o: Partial<MultiAgentRunDetail> = {}): MultiAgentRunDetail =>
  ({
    ran_at: "2026-12-15T10:00:00.000Z",
    total_duration_ms: null,
    agents: [run("r1", "Security", ["f1", "f3"]), run("r2", "Perf", ["f2"], { agent_deleted: true })],
    issues: [
      { key: "i1", finding_ids: ["f1", "f2"], run_ids: ["r1", "r2"] },
      { key: "i2", finding_ids: ["f3"], run_ids: ["r1"] },
    ],
    ...o,
  }) as unknown as MultiAgentRunDetail;

describe("results helpers", () => {
  it("AC23: alsoFoundBy names the other agents of the issue (with deleted suffix)", () => {
    expect(alsoFoundBy(detail(), "f1", "(deleted)")).toEqual(["Perf (deleted)"]);
    expect(alsoFoundBy(detail(), "f2", "(deleted)")).toEqual(["Security"]);
    expect(alsoFoundBy(detail(), "f3", "(deleted)")).toEqual([]);
  });

  it("AC35: agentLabel appends the suffix only for deleted agents", () => {
    expect(agentLabel("A", true, "(deleted)")).toBe("A (deleted)");
    expect(agentLabel("A", false, "(deleted)")).toBe("A");
  });

  it("AC30: headerTime is measured, elapsed while running, else unknown", () => {
    const now = new Date("2026-12-15T10:00:05.000Z").getTime();
    expect(headerTime(detail({ total_duration_ms: 8200 }), now)).toBe(8200);
    expect(headerTime(detail({ agents: [run("r1", "S", [], { status: "running" })] }), now)).toBe(5000);
    expect(headerTime(detail(), now)).toBeNull();
  });

  it("AC21/AC33: issueEntries pairs each issue with the originals of every agent that flagged it", () => {
    const entries = issueEntries(detail());
    expect(entries.map((e) => e.originals.map((o) => `${o.run.agent_name}:${o.finding.id}`))).toEqual([
      ["Security:f1", "Perf:f2"],
      ["Security:f3"],
    ]);
  });

  it("parseView / parseTab fall back to columns / all", () => {
    expect(parseView("tabs")).toBe("tabs");
    expect(parseView("x")).toBe("columns");
    expect(parseTab("r2", detail().agents)).toBe("r2");
    expect(parseTab("zzz", detail().agents)).toBe("all");
    expect(parseTab(null, detail().agents)).toBe("all");
  });
});
