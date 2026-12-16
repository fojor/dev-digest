import { describe, it, expect } from "vitest";
import type { MultiAgentAgentRun, MultiAgentIssue } from "@devdigest/shared";
import { verdictCells, verdictColor, verdictKey, visibleIssues } from "./helpers";

const issue = (key: string, conflict: boolean, verdicts: MultiAgentIssue["verdicts"] = []) =>
  ({ key, conflict, verdicts }) as unknown as MultiAgentIssue;

describe("disagreement helpers", () => {
  it("AC25: only conflicts filters the rows", () => {
    const rows = [issue("a", true), issue("b", false)];
    expect(visibleIssues(rows, true).map((i) => i.key)).toEqual(["a"]);
    expect(visibleIssues(rows, false).map((i) => i.key)).toEqual(["a", "b"]);
  });

  it("AC24: verdict label keys", () => {
    expect(verdictKey("CRITICAL")).toBe("severity.CRITICAL");
    expect(verdictKey("did_not_flag")).toBe("disagree.didNotFlag");
    expect(verdictKey("failed")).toBe("disagree.failed");
    expect(verdictKey("cancelled")).toBe("disagree.cancelled");
    expect(verdictKey("running")).toBe("disagree.running");
    expect(verdictColor("WARNING")).toBe("var(--warn)");
  });

  it("E18: cells follow the agents of the run; a missing verdict reads did_not_flag", () => {
    const agents = [{ run_id: "r1" }, { run_id: "r2" }] as unknown as MultiAgentAgentRun[];
    const cells = verdictCells(issue("a", true, [{ run_id: "r1", verdict: "WARNING" }]), agents);
    expect(cells.map((c) => [c.run.run_id, c.verdict])).toEqual([
      ["r1", "WARNING"],
      ["r2", "did_not_flag"],
    ]);
  });
});
