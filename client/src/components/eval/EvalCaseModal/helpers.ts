/* Pure rules of the eval case editor: a small unified-diff parser and the live validation of
   the expectations JSON. Mirrors the server rules (the server stays authoritative):
   structure (Zod), file in the frozen diff, range intersects a hunk (AC-11), no contradictory
   must_find / must_not_flag overlap (AC-12). No React, no i18n — callers translate the codes. */
import { EvalExpectations, type EvalExpectation } from "@/vendor/shared/contracts/eval";
import type { EvalCase, EvalCaseDraft, EvalCaseResultStatus } from "@devdigest/shared";
import { SKELETON_EXPECTATION } from "./constants";

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

export const normalizePath = (path: string): string =>
  path.startsWith("./") ? path.slice(2) : /^[ab]\//.test(path) ? path.slice(2) : path;

/** file → new-side line numbers that belong to a hunk (context and added lines). */
export function hunkLines(diff: string): Map<string, Set<number>> {
  const index = new Map<string, Set<number>>();
  let current: Set<number> | null = null;
  let next = 0;
  let remaining = 0;
  for (const line of diff.split("\n")) {
    if (remaining <= 0 && line.startsWith("+++ ")) {
      const path = line.slice(4).trim();
      if (path === "/dev/null") {
        current = null;
      } else {
        const key = normalizePath(path);
        current = index.get(key) ?? new Set<number>();
        index.set(key, current);
      }
      continue;
    }
    const header = HUNK_HEADER.exec(line);
    if (header) {
      next = Number(header[1]);
      remaining = header[2] === undefined ? 1 : Number(header[2]);
      continue;
    }
    if (!current || remaining <= 0) continue;
    if (line.startsWith("-") || line.startsWith("\\")) continue;
    current.add(next);
    next += 1;
    remaining -= 1;
  }
  return index;
}

export type ExpectationsIssue =
  | { code: "invalid_json" }
  | { code: "not_valid"; detail: string }
  | { code: "bad_range"; index: number }
  | { code: "file_not_in_diff"; index: number; file: string }
  | { code: "no_hunk"; index: number; file: string }
  | { code: "contradictory"; index: number };

export type ExpectationsValidation =
  | { ok: true; expectations: EvalExpectation[] }
  | { ok: false; issue: ExpectationsIssue };

const overlaps = (a: EvalExpectation, b: EvalExpectation): boolean =>
  a.start_line <= b.end_line && b.start_line <= a.end_line;

/** Validates the editor text against the frozen diff; the first problem found is returned. */
export function validateExpectationsText(text: string, diff: string): ExpectationsValidation {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, issue: { code: "invalid_json" } };
  }
  if (Array.isArray(raw)) {
    const bad = raw.findIndex(
      (e) =>
        e !== null &&
        typeof e === "object" &&
        typeof (e as { start_line?: unknown }).start_line === "number" &&
        typeof (e as { end_line?: unknown }).end_line === "number" &&
        (e as { start_line: number }).start_line > (e as { end_line: number }).end_line,
    );
    if (bad >= 0) return { ok: false, issue: { code: "bad_range", index: bad } };
  }
  const parsed = EvalExpectations.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const where = first && first.path.length > 0 ? `${first.path.join(".")}: ` : "";
    return { ok: false, issue: { code: "not_valid", detail: `${where}${first?.message ?? ""}` } };
  }
  const expectations = parsed.data;

  const lines = hunkLines(diff);
  for (const [index, exp] of expectations.entries()) {
    const set = lines.get(normalizePath(exp.file));
    if (!set) return { ok: false, issue: { code: "file_not_in_diff", index, file: exp.file } };
    let hit = false;
    for (let n = exp.start_line; n <= exp.end_line && !hit; n += 1) hit = set.has(n);
    if (!hit) return { ok: false, issue: { code: "no_hunk", index, file: exp.file } };
  }
  for (const [index, a] of expectations.entries()) {
    if (a.kind !== "must_find") continue;
    const clash = expectations.some(
      (b) => b.kind === "must_not_flag" && normalizePath(a.file) === normalizePath(b.file) && overlaps(a, b),
    );
    if (clash) return { ok: false, issue: { code: "contradictory", index } };
  }
  return { ok: true, expectations };
}

/** Pretty-printed expectations for the editor. */
export const stringifyExpectations = (expectations: readonly EvalExpectation[]): string =>
  JSON.stringify(expectations, null, 2);

/** Appends a finding skeleton to the JSON text (an unparseable text is replaced by a fresh array). */
export function appendSkeleton(text: string, file: string): string {
  let list: unknown[] = [];
  try {
    const parsed: unknown = JSON.parse(text);
    if (Array.isArray(parsed)) list = parsed;
  } catch {
    list = [];
  }
  return JSON.stringify([...list, { ...SKELETON_EXPECTATION, file }], null, 2);
}

/** The server-side expectations of a case or draft, normalised for comparison (dirty check). */
export const normalizeText = (text: string): string => {
  try {
    return JSON.stringify(JSON.parse(text));
  } catch {
    return text.trim();
  }
};

/** Draft warnings that make saving impossible (no diff was captured). */
export const BLOCKING_WARNINGS = ["diff_unavailable", "diff_too_large"] as const;

export function isBlockedDraft(draft: Pick<EvalCaseDraft, "warnings"> | null): boolean {
  return draft !== null && draft.warnings.some((w) => (BLOCKING_WARNINGS as readonly string[]).includes(w));
}

/** Severity · category chip text of the first must_find, or null when there is none (AC-9). */
export function firstMustFindChip(expectations: EvalCase["expectations"]): string | null {
  const first = expectations.find((e) => e.kind === "must_find");
  if (!first) return null;
  return [first.severity, first.category].filter((x): x is string => !!x).join(" · ") || null;
}

export type DiffLineKind = "add" | "del" | "hunk" | "file" | "context";

/** Kind of one unified-diff line, for highlighting the read-only input diff (screen 06). */
export function diffLineKind(line: string): DiffLineKind {
  if (line.startsWith("+++ ") || line.startsWith("--- ") || line.startsWith("diff --git")) return "file";
  if (line.startsWith("@@")) return "hunk";
  if (line.startsWith("+")) return "add";
  if (line.startsWith("-")) return "del";
  return "context";
}

/** Milliseconds as seconds with one decimal ("1.8"). */
export const formatSeconds = (ms: number): string => (ms / 1000).toFixed(1);

export type CaseRowState = EvalCaseResultStatus | "never_run" | "draft";

/** Status shown in a case row: a draft is "draft", an unrun case "never run" (AC-9). */
export function caseRowState(c: Pick<EvalCase, "status" | "last_result">): CaseRowState {
  if (c.status === "draft") return "draft";
  return c.last_result?.status ?? "never_run";
}
