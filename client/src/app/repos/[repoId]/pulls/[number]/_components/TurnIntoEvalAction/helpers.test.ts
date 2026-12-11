import { describe, it, expect } from "vitest";
import type { EvalCaseLink } from "@devdigest/shared";
import { actionState } from "./helpers";

const open = { accepted_at: null, dismissed_at: null };
const accepted = { accepted_at: "2026-01-01", dismissed_at: null };
const dismissed = { accepted_at: null, dismissed_at: "2026-01-01" };
const link: EvalCaseLink = { finding_id: "f1", case_id: "c1", owner_kind: "agent", owner_id: "a1" };

describe("actionState", () => {
  it("creates for accepted and dismissed findings with an agent (AC-1)", () => {
    expect(actionState(accepted, "a1", null)).toBe("create");
    expect(actionState(dismissed, "a1", undefined)).toBe("create");
  });
  it("is disabled until the finding is decided (AC-2)", () => {
    expect(actionState(open, "a1", null)).toBe("disabled:decide");
  });
  it("is disabled without an agent (AC-2)", () => {
    expect(actionState(accepted, null, null)).toBe("disabled:no_agent");
    expect(actionState(accepted, undefined, null)).toBe("disabled:no_agent");
  });
  it("opens the existing case when linked (AC-8)", () => {
    expect(actionState(accepted, "a1", link)).toBe("open");
    expect(actionState(open, null, link)).toBe("open");
  });
});
