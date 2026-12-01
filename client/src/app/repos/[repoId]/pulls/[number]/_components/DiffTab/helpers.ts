import type { FindingRecord, PrFile, ReviewRecord, SmartDiffResponse, SmartDiffRole } from "@devdigest/shared";
import type { Severity } from "@devdigest/ui";
import type { DiffFinding } from "@/components/diff-viewer";
import { SEVERITY_ORDER, UNGROUPED_FALLBACK_ROLE } from "./constants";

/**
 * Findings of the newest review per agent (`agent_id ?? "∅"`). `reviews` come
 * newest-first. Same rule as `latestFindingsPerAgent` in
 * server/src/modules/reviews/domain/smart-diff/policies.ts — keep both in sync.
 */
export function selectDiffFindings(reviews: ReviewRecord[]): FindingRecord[] {
  const seen = new Set<string>();
  const out: FindingRecord[] = [];
  for (const r of reviews) {
    const key = r.agent_id ?? "∅";
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(...r.findings);
  }
  return out;
}

/** Findings as the diff viewer needs them; dismissed ones are muted. */
export function toDiffFindings(findings: FindingRecord[]): DiffFinding[] {
  return findings.map((f) => ({
    id: f.id,
    path: f.file,
    line: f.start_line,
    severity: f.severity,
    muted: !!f.dismissed_at,
  }));
}

/**
 * Bucket PR files by the server's groups (bucket order from the response, file
 * order from `files`). Files missing from the response go to the core bucket.
 */
export function groupFiles(
  files: PrFile[],
  sd: SmartDiffResponse,
): { role: SmartDiffRole; files: PrFile[] }[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const placed = new Set<string>();
  const groups = sd.groups.map((g) => {
    const members: PrFile[] = [];
    for (const f of files) {
      if (g.files.some((gf) => gf.path === f.path) && !placed.has(f.path)) {
        members.push(byPath.get(f.path)!);
        placed.add(f.path);
      }
    }
    return { role: g.role, files: members };
  });
  const leftovers = files.filter((f) => !placed.has(f.path));
  if (leftovers.length > 0) {
    const bucket = groups.find((g) => g.role === UNGROUPED_FALLBACK_ROLE);
    if (bucket) bucket.files.push(...leftovers);
    else groups.unshift({ role: UNGROUPED_FALLBACK_ROLE, files: leftovers });
  }
  return groups.filter((g) => g.files.length > 0);
}

/**
 * Non-dismissed findings on these files, counted per severity, strongest first;
 * severities with no finding are left out.
 */
export function countFindingsBySeverity(
  files: PrFile[],
  items: DiffFinding[],
): { severity: Severity; count: number }[] {
  const paths = new Set(files.map((f) => f.path));
  const counts = new Map<Severity, number>();
  for (const it of items) {
    if (it.muted || !paths.has(it.path)) continue;
    counts.set(it.severity, (counts.get(it.severity) ?? 0) + 1);
  }
  return SEVERITY_ORDER.filter((sev) => counts.has(sev)).map((severity) => ({
    severity,
    count: counts.get(severity)!,
  }));
}

/** Files with at least one non-dismissed finding of this severity, in input order. */
export function filesWithSeverity(files: PrFile[], items: DiffFinding[], severity: Severity): PrFile[] {
  const hit = new Set(items.filter((it) => !it.muted && it.severity === severity).map((it) => it.path));
  return files.filter((f) => hit.has(f.path));
}

export function reviewState(reviews: ReviewRecord[] | undefined): "loading" | "not_run" | "reviewed" {
  if (!reviews) return "loading";
  return reviews.length === 0 ? "not_run" : "reviewed";
}
