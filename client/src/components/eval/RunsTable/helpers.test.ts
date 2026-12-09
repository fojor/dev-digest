import { describe, expect, it } from "vitest";
import type { EvalRun } from "@devdigest/shared";
import { canCompare, formatDuration, formatRanAt, isComparable, orderForCompare, runModel, toggleId } from "./helpers";

const run = (over: Partial<EvalRun> = {}): EvalRun =>
  ({
    id: "r1",
    owner_kind: "agent",
    owner_id: "a1",
    scope: "full",
    status: "completed",
    started_at: "2026-05-29T09:14:00.000Z",
    config: { kind: "agent", model: "gpt-4.1" },
    ...over,
  }) as EvalRun;

describe("canCompare (AC-39)", () => {
  it("needs exactly two completed full runs of the same owner", () => {
    expect(canCompare([run()])).toBe(false);
    expect(canCompare([run({ id: "a" }), run({ id: "b" }), run({ id: "c" })])).toBe(false);
    expect(canCompare([run({ id: "a" }), run({ id: "b" })])).toBe(true);
    expect(canCompare([run({ id: "a" }), run({ id: "b", scope: "single_case" })])).toBe(false);
    expect(canCompare([run({ id: "a" }), run({ id: "b", status: "failed" })])).toBe(false);
    expect(canCompare([run({ id: "a" }), run({ id: "b", owner_id: "a2" })])).toBe(false);
  });
});

describe("run helpers", () => {
  it("orders by start time, oldest first", () => {
    const older = run({ id: "old", started_at: "2026-05-19T10:00:00.000Z" });
    const newer = run({ id: "new" });
    expect(orderForCompare(newer, older).map((r) => r.id)).toEqual(["old", "new"]);
  });

  it("reads the model of an agent and of a skill run", () => {
    expect(runModel(run())).toBe("gpt-4.1");
    const skill = run({ config: { kind: "skill", host_agent: { model: "claude" } } as EvalRun["config"] });
    expect(runModel(skill)).toBe("claude");
  });

  it("isComparable excludes single-case and unfinished runs", () => {
    expect(isComparable({ scope: "full", status: "running" })).toBe(false);
    expect(isComparable({ scope: "single_case", status: "completed" })).toBe(false);
  });

  it("toggles ids, formats time and duration", () => {
    expect(toggleId(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleId(["a", "b"], "a")).toEqual(["b"]);
    expect(formatRanAt("2026-05-29T09:14:00.000Z")).toBe("2026-05-29 09:14");
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(850)).toBe("850 ms");
    expect(formatDuration(12_400)).toBe("12.4 s");
    expect(formatDuration(185_000)).toBe("3m 05s");
  });
});
