import { describe, expect, it } from "vitest";
import type { EvalRunConfig } from "@devdigest/shared";
import { changedCases, configChanges, configParts, hasChanges, lineDiff, toPoints } from "./helpers";

describe("lineDiff", () => {
  it("marks removed, added and unchanged lines", () => {
    expect(lineDiff("a\nb\nc", "a\nx\nc")).toEqual([
      { kind: "same", text: "a" },
      { kind: "del", text: "b" },
      { kind: "add", text: "x" },
      { kind: "same", text: "c" },
    ]);
  });

  it("handles pure additions and identical texts", () => {
    expect(lineDiff("a", "a\nb")).toEqual([
      { kind: "same", text: "a" },
      { kind: "add", text: "b" },
    ]);
    expect(hasChanges(lineDiff("same", "same"))).toBe(false);
    expect(hasChanges(lineDiff("a", "b"))).toBe(true);
  });
});

const agent = (model: string, prompt = "p"): EvalRunConfig => ({
  kind: "agent",
  agent_version: 1,
  fingerprint: "f",
  provider: "openai",
  model,
  strategy: "single",
  system_prompt: prompt,
  skills: [],
});

describe("config helpers", () => {
  it("lists only changed model / provider / strategy", () => {
    expect(configChanges(agent("a"), agent("b"))).toEqual([{ field: "model", from: "a", to: "b" }]);
    expect(configChanges(agent("a"), agent("a"))).toEqual([]);
  });

  it("reads the host agent of a skill config and its skill body", () => {
    const skill: EvalRunConfig = {
      kind: "skill",
      skill_id: "s",
      skill_version: 2,
      skill_body: "body",
      fingerprint: "f",
      host_agent: { id: "h", name: "H", version: 1, provider: "p", model: "m", strategy: "s", system_prompt: "x" },
    };
    expect(configParts(skill)).toMatchObject({ model: "m", text: "body", textKind: "skill" });
  });

  it("converts deltas to points and filters unchanged cases", () => {
    expect(toPoints(0.05)).toBeCloseTo(5);
    expect(toPoints(null)).toBeNull();
    expect(
      changedCases([
        { base_status: "passed", head_status: "passed" },
        { base_status: "passed", head_status: "failed" },
        { base_status: null, head_status: "passed" },
      ]),
    ).toHaveLength(2);
    expect(changedCases(null)).toEqual([]);
  });
});
