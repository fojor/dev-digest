import { describe, it, expect } from "vitest";
import type { FindingRecord, PrFile, ReviewRecord, SmartDiffResponse } from "@devdigest/shared";
import type { DiffFinding } from "@/components/diff-viewer";
import { countFindingsBySeverity, filesWithSeverity, groupFiles, reviewState, selectDiffFindings, toDiffFindings } from "./helpers";

const finding = (id: string, over: Partial<FindingRecord> = {}): FindingRecord => ({
  id,
  severity: "WARNING",
  category: "bug",
  title: id,
  file: "a.ts",
  start_line: 1,
  end_line: 1,
  rationale: "r",
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r",
  accepted_at: null,
  dismissed_at: null,
  ...over,
});
const review = (id: string, agent: string | null, findings: FindingRecord[]): ReviewRecord =>
  ({ id, agent_id: agent, findings }) as ReviewRecord;
const file = (path: string): PrFile => ({ path, additions: 1, deletions: 0, patch: null });

describe("selectDiffFindings", () => {
  it("keeps only the newest review per agent (reviews are newest-first)", () => {
    const out = selectDiffFindings([review("r2", "a1", [finding("new")]), review("r1", "a1", [finding("old")])]);
    expect(out.map((f) => f.id)).toEqual(["new"]);
  });
  it("keeps one review for each of two agents", () => {
    const out = selectDiffFindings([review("r3", "a1", [finding("x")]), review("r2", "a2", [finding("y")]), review("r1", "a1", [finding("z")])]);
    expect(out.map((f) => f.id)).toEqual(["x", "y"]);
  });
  it("treats a null agent as one key", () => {
    const out = selectDiffFindings([review("r2", null, [finding("x")]), review("r1", null, [finding("y")])]);
    expect(out.map((f) => f.id)).toEqual(["x"]);
  });
});

describe("toDiffFindings", () => {
  it("maps start_line and mutes dismissed findings", () => {
    const [a, b] = toDiffFindings([finding("a", { start_line: 4 }), finding("b", { dismissed_at: "2026-01-01" })]);
    expect(a).toMatchObject({ path: "a.ts", line: 4, muted: false });
    expect(b!.muted).toBe(true);
  });
});

describe("groupFiles", () => {
  const sd = (groups: SmartDiffResponse["groups"]): SmartDiffResponse => ({
    groups,
    split_suggestion: { too_big: false, total_lines: 0, proposed_splits: [] },
  });
  const g = (role: SmartDiffResponse["groups"][number]["role"], paths: string[]) => ({
    role,
    files: paths.map((path) => ({ path, additions: 1, deletions: 0, finding_lines: [] })),
  });

  it("takes bucket order from the response and file order from the PR", () => {
    const out = groupFiles([file("b.ts"), file("t.test.ts"), file("a.ts")], sd([g("core", ["a.ts", "b.ts"]), g("tests", ["t.test.ts"])]));
    expect(out.map((x) => x.role)).toEqual(["core", "tests"]);
    expect(out[0]!.files.map((f) => f.path)).toEqual(["b.ts", "a.ts"]);
  });
  it("puts files missing from the response into the core bucket (created first if absent)", () => {
    const withCore = groupFiles([file("a.ts"), file("new.ts")], sd([g("core", ["a.ts"])]));
    expect(withCore[0]!.files.map((f) => f.path)).toEqual(["a.ts", "new.ts"]);
    const noCore = groupFiles([file("new.ts"), file("R.md")], sd([g("docs", ["R.md"])]));
    expect(noCore.map((x) => x.role)).toEqual(["core", "docs"]);
  });
});

describe("countFindingsBySeverity", () => {
  const item = (path: string, severity: DiffFinding["severity"], muted = false): DiffFinding => ({
    id: path + severity + muted,
    path,
    line: 1,
    severity,
    muted,
  });
  it("counts active findings per severity, strongest first, only for these files", () => {
    const files = [file("a.ts"), file("b.ts")];
    const items = [
      item("a.ts", "SUGGESTION"),
      item("a.ts", "WARNING"),
      item("b.ts", "SUGGESTION"),
      item("b.ts", "CRITICAL", true), // dismissed: not counted
      item("other.ts", "CRITICAL"), // another group's file
    ];
    expect(countFindingsBySeverity(files, items)).toEqual([
      { severity: "WARNING", count: 1 },
      { severity: "SUGGESTION", count: 2 },
    ]);
  });
  it("is empty when every finding is dismissed", () => {
    expect(countFindingsBySeverity([file("a.ts")], [item("a.ts", "WARNING", true)])).toEqual([]);
  });
});

describe("filesWithSeverity", () => {
  it("keeps files with an active finding of that severity, in input order", () => {
    const items: DiffFinding[] = [
      { id: "1", path: "b.ts", line: 1, severity: "CRITICAL", muted: false },
      { id: "2", path: "a.ts", line: 1, severity: "CRITICAL", muted: false },
      { id: "3", path: "c.ts", line: 1, severity: "WARNING", muted: false },
      { id: "4", path: "d.ts", line: 1, severity: "CRITICAL", muted: true },
    ];
    const files = [file("a.ts"), file("b.ts"), file("c.ts"), file("d.ts")];
    expect(filesWithSeverity(files, items, "CRITICAL").map((f) => f.path)).toEqual(["a.ts", "b.ts"]);
  });
});

describe("reviewState", () => {
  it("distinguishes loading, not run and reviewed", () => {
    expect(reviewState(undefined)).toBe("loading");
    expect(reviewState([])).toBe("not_run");
    expect(reviewState([review("r", null, [])])).toBe("reviewed");
  });
});
