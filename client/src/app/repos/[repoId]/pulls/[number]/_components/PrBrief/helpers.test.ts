import { describe, expect, it } from "vitest";
import type { PrBrief, PrBriefResponse, ReviewRecord } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import {
  basedOnParts,
  briefStatus,
  currentFailure,
  failureReasonKey,
  generatedWithout,
  isChangedFile,
  isOutdated,
  latestVerdict,
  shortSha,
  shouldAutoRun,
} from "./helpers";

const brief = (over: Partial<PrBrief["provenance"]> = {}): PrBrief => ({
  summary: "S",
  risks: [],
  review_focus: [],
  provenance: {
    head_sha: "abc1234def",
    trigger: "user",
    generated_at: "2026-12-05T10:00:00.000Z",
    provider: "openai",
    model: "gpt-4.1",
    facts_used: ["pr_title"],
    facts_missing: ["intent", "linked_issue"],
    facts_shortened: [],
    intent_from_earlier_commit: false,
    omitted_files: 0,
    removed_items: 2,
    ...over,
  },
});

const state = (over: Partial<PrBriefResponse> = {}): PrBriefResponse => ({
  pr_id: "p1",
  head_sha: "abc1234def",
  brief: null,
  generating: null,
  auto_eligible: false,
  model_key_configured: true,
  last_failure: null,
  ...over,
});

describe("briefStatus", () => {
  it("covers every state", () => {
    expect(briefStatus({ loaded: false, hasBrief: false, trigger: null })).toBe("loading");
    expect(briefStatus({ loaded: true, hasBrief: false, trigger: null })).toBe("empty");
    expect(briefStatus({ loaded: true, hasBrief: false, trigger: "user" })).toBe("first_generating");
    expect(briefStatus({ loaded: true, hasBrief: false, trigger: "auto" })).toBe("first_generating");
    expect(briefStatus({ loaded: true, hasBrief: true, trigger: null })).toBe("ready");
    expect(briefStatus({ loaded: true, hasBrief: true, trigger: "user" })).toBe("regenerating");
    expect(briefStatus({ loaded: true, hasBrief: true, trigger: "auto" })).toBe("auto_regenerating");
  });
});

describe("isOutdated (AC34)", () => {
  it("is true only for another commit with nothing running", () => {
    expect(isOutdated(brief(), "ffff000", false)).toBe(true);
    expect(isOutdated(brief(), "abc1234def", false)).toBe(false);
    expect(isOutdated(brief(), "ffff000", true)).toBe(false);
    expect(isOutdated(null, "ffff000", false)).toBe(false);
  });
});

describe("failureReasonKey (C10)", () => {
  it("keeps known codes, maps 429 to rate_limited, falls back to unknown", () => {
    expect(failureReasonKey("timeout")).toBe("timeout");
    expect(failureReasonKey("something_new")).toBe("unknown");
    expect(failureReasonKey(null, new Error("x"))).toBe("unknown");
    expect(failureReasonKey(null, new ApiError("Too many", 429))).toBe("rate_limited");
  });
});

describe("currentFailure", () => {
  const failure = { reason: "timeout" as const, trigger: "auto" as const, head_sha: "x", at: "2026-12-05T11:00:00.000Z" };
  it("shows a failure newer than the brief, or any failure without a brief", () => {
    expect(currentFailure(state({ last_failure: failure }))).toEqual(failure);
    expect(currentFailure(state({ brief: brief(), last_failure: failure }))).toEqual(failure);
    expect(currentFailure(state({ brief: brief({ generated_at: "2026-12-05T12:00:00.000Z" }), last_failure: failure }))).toBeNull();
    expect(currentFailure(state())).toBeNull();
  });
});

describe("generatedWithout (AC9)", () => {
  it("lists only Intent and Blast radius", () => {
    expect(generatedWithout(["linked_issue", "blast_radius", "intent"])).toEqual(["intent", "blast_radius"]);
    expect(generatedWithout(["linked_issue"])).toEqual([]);
  });
});

describe("basedOnParts / shortSha", () => {
  it("exposes the provenance as data", () => {
    expect(shortSha("abc1234def")).toBe("abc1234");
    const parts = basedOnParts(brief().provenance);
    expect(parts).toMatchObject({ model: "gpt-4.1", sha: "abc1234", removed: 2, missing: ["intent", "linked_issue"] });
  });
});

describe("latestVerdict (AC24, E19)", () => {
  const review = (over: Partial<ReviewRecord>): ReviewRecord =>
    ({ id: "r", verdict: null, summary: null, score: null, agent_name: null, findings: [], ...over }) as ReviewRecord;

  it("picks the first review with a verdict and counts active blockers", () => {
    const v = latestVerdict([
      review({ id: "none" }),
      review({
        id: "new",
        verdict: "request_changes",
        score: 40,
        summary: "Bad",
        agent_name: "Sec",
        findings: [
          { severity: "CRITICAL", dismissed_at: null },
          { severity: "CRITICAL", dismissed_at: "x" },
          { severity: "WARNING", dismissed_at: null },
        ] as ReviewRecord["findings"],
      }),
      review({ id: "old", verdict: "approve" }),
    ]);
    expect(v).toMatchObject({ verdict: "request_changes", score: 40, findingsCount: 3, blockers: 1, agentName: "Sec" });
  });

  it("is null without any verdict", () => {
    expect(latestVerdict([review({})])).toBeNull();
    expect(latestVerdict(undefined)).toBeNull();
  });
});

describe("isChangedFile (AC27)", () => {
  it("matches exact PR paths only", () => {
    expect(isChangedFile("src/a.ts", ["src/a.ts"])).toBe(true);
    expect(isChangedFile("src/b.ts", ["src/a.ts"])).toBe(false);
  });
});

describe("shouldAutoRun", () => {
  it("needs auto_eligible and nothing in flight", () => {
    expect(shouldAutoRun(state({ auto_eligible: true }))).toBe(true);
    expect(shouldAutoRun(state({ auto_eligible: false }))).toBe(false);
    expect(shouldAutoRun(state({ auto_eligible: true, model_key_configured: false }))).toBe(false);
    expect(shouldAutoRun(state({ auto_eligible: true, generating: { trigger: "user", head_sha: "x" } }))).toBe(false);
  });
});
