import { describe, it, expect } from "vitest";
import type { MultiAgentAgentRun } from "@devdigest/shared";
import { changedStatuses, statusSnapshot } from "./helpers";

const agent = (run_id: string, status: string) =>
  ({ run_id, agent_name: `Agent ${run_id}`, status }) as unknown as MultiAgentAgentRun;

describe("status announcer helpers", () => {
  it("NFR6: a changed status yields one change, unchanged yields none, the first render none", () => {
    const before = [agent("r1", "running"), agent("r2", "running")];
    const after = [agent("r1", "done"), agent("r2", "running")];
    expect(changedStatuses(null, before)).toEqual([]);
    expect(changedStatuses(statusSnapshot(before), before)).toEqual([]);
    expect(changedStatuses(statusSnapshot(before), after)).toEqual([
      { runId: "r1", agent: "Agent r1", status: "done" },
    ]);
  });
});
