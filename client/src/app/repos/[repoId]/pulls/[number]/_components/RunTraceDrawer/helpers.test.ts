import { describe, it, expect } from "vitest";
import { SKIP_REASONS } from "./constants";
import { docOrigin, skipReasonKey, toolCallKeys } from "./helpers";
import runs from "../../../../../../../../messages/en/runs.json";


describe("toolCallKeys", () => {
  it("keys a call by its tool and args", () => {
    expect(
      toolCallKeys([
        { tool: "read_file", args: "a.ts" },
        { tool: "grep", args: "foo" },
      ]),
    ).toEqual(["read_file(a.ts)", "grep(foo)"]);
  });

  it("suffixes identical repeated calls instead of producing a duplicate key", () => {
    const call = { tool: "read_file", args: "a.ts" };
    expect(toolCallKeys([call, { tool: "grep", args: "x" }, call, call])).toEqual([
      "read_file(a.ts)",
      "grep(x)",
      "read_file(a.ts)#1",
      "read_file(a.ts)#2",
    ]);
  });

  it("treats the same tool with different args as different calls", () => {
    expect(
      toolCallKeys([
        { tool: "read_file", args: "a.ts" },
        { tool: "read_file", args: "b.ts" },
      ]),
    ).toEqual(["read_file(a.ts)", "read_file(b.ts)"]);
  });
});

describe("skipReasonKey", () => {
  it("has a message for every known reason and falls back to unknown", () => {
    for (const r of SKIP_REASONS) expect(Object.keys(runs.trace.skipReasons)).toContain(skipReasonKey(r));
    expect(skipReasonKey("not_found")).toBe("not_found");
    expect(skipReasonKey("brand_new")).toBe("unknown");
    expect(Object.keys(runs.trace.skipReasons)).toContain("unknown");
  });
});

describe("docOrigin", () => {
  it("names the skill for inherited docs and falls back to agent", () => {
    expect(docOrigin({ origin: "skill", skill_name: "Sec" })).toEqual({ kind: "skill", skill: "Sec" });
    expect(docOrigin({ origin: "skill", skill_name: null })).toEqual({ kind: "agent", skill: "" });
    expect(docOrigin({ origin: "agent", skill_name: null }).kind).toBe("agent");
  });
});
