import { describe, expect, it } from "vitest";
import {
  appendSkeleton,
  caseRowState,
  diffLineKind,
  firstMustFindChip,
  hunkLines,
  isBlockedDraft,
  validateExpectationsText,
} from "./helpers";

const DIFF = [
  "--- a/src/config.ts",
  "+++ b/src/config.ts",
  "@@ -10,3 +10,4 @@",
  " export const config = {",
  "   port: 3000,",
  '+  key: "x",',
  " };",
  "--- a/src/other.ts",
  "+++ b/src/other.ts",
  "@@ -1 +1,2 @@",
  " a",
  "+b",
].join("\n");

const exp = (over: Record<string, unknown> = {}) => ({
  kind: "must_find",
  file: "src/config.ts",
  start_line: 12,
  end_line: 12,
  ...over,
});
const text = (...items: unknown[]) => JSON.stringify(items);

describe("hunkLines", () => {
  it("collects new-side context and added lines per file, skipping removed lines", () => {
    const lines = hunkLines(`${DIFF}\n--- a/x.ts\n+++ b/x.ts\n@@ -1,2 +1,1 @@\n-gone\n kept`);
    expect([...lines.get("src/config.ts")!]).toEqual([10, 11, 12, 13]);
    expect([...lines.get("src/other.ts")!]).toEqual([1, 2]);
    expect([...lines.get("x.ts")!]).toEqual([1]);
  });

  it("treats a hunk header without a count as one line", () => {
    expect([...hunkLines("+++ b/a.ts\n@@ -3 +3 @@\n+z").get("a.ts")!]).toEqual([3]);
  });
});

describe("validateExpectationsText", () => {
  it("accepts a valid expectation inside a hunk (AC-10)", () => {
    const r = validateExpectationsText(text(exp()), DIFF);
    expect(r.ok).toBe(true);
  });

  it("rejects text that is not JSON", () => {
    expect(validateExpectationsText("[", DIFF)).toEqual({ ok: false, issue: { code: "invalid_json" } });
  });

  it("rejects an empty list and a missing field via the schema", () => {
    expect(validateExpectationsText("[]", DIFF)).toMatchObject({ ok: false, issue: { code: "not_valid" } });
    expect(validateExpectationsText(text({ kind: "must_find" }), DIFF)).toMatchObject({
      ok: false,
      issue: { code: "not_valid" },
    });
  });

  it("rejects more than 20 expectations", () => {
    const many = Array.from({ length: 21 }, () => exp());
    expect(validateExpectationsText(JSON.stringify(many), DIFF)).toMatchObject({
      ok: false,
      issue: { code: "not_valid" },
    });
  });

  it("rejects start_line after end_line (AC-11)", () => {
    expect(validateExpectationsText(text(exp({ start_line: 13, end_line: 11 })), DIFF)).toEqual({
      ok: false,
      issue: { code: "bad_range", index: 0 },
    });
  });

  it("rejects a file that is not in the frozen diff (AC-11)", () => {
    expect(validateExpectationsText(text(exp({ file: "nope.ts" })), DIFF)).toEqual({
      ok: false,
      issue: { code: "file_not_in_diff", index: 0, file: "nope.ts" },
    });
  });

  it("rejects a range that touches no hunk (AC-11)", () => {
    expect(validateExpectationsText(text(exp({ start_line: 40, end_line: 41 })), DIFF)).toEqual({
      ok: false,
      issue: { code: "no_hunk", index: 0, file: "src/config.ts" },
    });
  });

  it("accepts a range that only partly intersects a hunk", () => {
    expect(validateExpectationsText(text(exp({ start_line: 13, end_line: 99 })), DIFF).ok).toBe(true);
  });

  it("rejects a must_find overlapping a must_not_flag on the same file (AC-12)", () => {
    const r = validateExpectationsText(text(exp(), exp({ kind: "must_not_flag", start_line: 11, end_line: 12 })), DIFF);
    expect(r).toEqual({ ok: false, issue: { code: "contradictory", index: 0 } });
  });

  it("allows a must_not_flag on a different range of the same file", () => {
    const r = validateExpectationsText(text(exp(), exp({ kind: "must_not_flag", start_line: 10, end_line: 10 })), DIFF);
    expect(r.ok).toBe(true);
  });
});

describe("appendSkeleton", () => {
  it("adds a skeleton to an existing list and recovers from broken text", () => {
    const added = JSON.parse(appendSkeleton(text(exp()), "src/a.ts")) as unknown[];
    expect(added).toHaveLength(2);
    expect(JSON.parse(appendSkeleton("[", "src/a.ts"))).toHaveLength(1);
  });
});

describe("case row helpers", () => {
  it("builds the severity · category chip from the first must_find, or null", () => {
    const e = (kind: "must_find" | "must_not_flag", severity?: string, category?: string) => ({
      kind,
      file: "a",
      start_line: 1,
      end_line: 1,
      severity,
      category,
    });
    expect(firstMustFindChip([e("must_not_flag", "INFO", "x"), e("must_find", "CRITICAL", "security")])).toBe(
      "CRITICAL · security",
    );
    expect(firstMustFindChip([e("must_not_flag")])).toBeNull();
  });

  it("maps a case to its row state", () => {
    const last = { run_id: "r", status: "failed" as const, expected_count: 1, got_count: 0, duration_ms: 1, cost_usd: 0, cost_partial: false };
    expect(caseRowState({ status: "draft", last_result: last })).toBe("draft");
    expect(caseRowState({ status: "confirmed", last_result: null })).toBe("never_run");
    expect(caseRowState({ status: "confirmed", last_result: last })).toBe("failed");
  });

  it("flags drafts whose diff could not be captured", () => {
    expect(isBlockedDraft({ warnings: ["diff_unavailable"] })).toBe(true);
    expect(isBlockedDraft({ warnings: ["anchor_outside_diff"] })).toBe(false);
    expect(isBlockedDraft(null)).toBe(false);
  });
});

describe("diffLineKind", () => {
  it("tells file headers, hunk headers, added, removed and context lines apart", () => {
    expect(diffLineKind("diff --git a/x b/x")).toBe("file");
    expect(diffLineKind("--- a/src/config.ts")).toBe("file");
    expect(diffLineKind("+++ b/src/config.ts")).toBe("file");
    expect(diffLineKind("@@ -10,3 +10,4 @@")).toBe("hunk");
    expect(diffLineKind('+  key: "x",')).toBe("add");
    expect(diffLineKind("-  old: 1,")).toBe("del");
    expect(diffLineKind(" export const config = {")).toBe("context");
    expect(diffLineKind("")).toBe("context");
  });
});
