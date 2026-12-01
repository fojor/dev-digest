/* Review findings inside the diff (Smart Diff). Pure helpers + the API shape
   the viewer needs; mirrors comments.ts. Findings arrive already derived by
   the route (DiffTab) — the viewer only anchors and decorates them. */
import type { ReactNode } from "react";
import type { Severity } from "@devdigest/ui";
import { lineKey } from "./comments";
import { SEVERITY_RANK } from "./constants";

/** One finding as the viewer needs it (anchor + severity + dismissed flag). */
export interface DiffFinding {
  id: string;
  path: string;
  /** New-side line number the finding is anchored to (`start_line`). */
  line: number;
  severity: Severity;
  /** Dismissed findings still render but don't count or colour anything. */
  muted: boolean;
}

export interface DiffFindingsApi {
  items: DiffFinding[];
  /** Same toggle as the GitHub comments: shows the cards, not bars/labels/dots. */
  show: boolean;
  /** Translated severity labels (blocker / warning / suggestion). */
  severityLabels: Record<Severity, string>;
  outsideDiffTitle: string;
  /** aria-label/title of the file-header dot. */
  fileDotLabel: string;
  /** Route-owned slot that renders one finding card. */
  renderFinding: (f: DiffFinding) => ReactNode;
}

/** Key a finding is matched on: new side only (equals keysForLine's RIGHT key). */
export function findingLineKey(line: number): string {
  return lineKey("RIGHT", line) as string;
}

/** Split findings into ones anchored to a rendered new-side line and the rest. */
export function partitionFindings(
  items: DiffFinding[],
  renderedKeys: Set<string>,
): { matched: Map<string, DiffFinding[]>; outside: DiffFinding[] } {
  const matched = new Map<string, DiffFinding[]>();
  const outside: DiffFinding[] = [];
  for (const f of items) {
    const key = findingLineKey(f.line);
    if (renderedKeys.has(key)) {
      const list = matched.get(key) ?? [];
      list.push(f);
      matched.set(key, list);
    } else {
      outside.push(f);
    }
  }
  return { matched, outside };
}

/** Highest severity among the non-muted findings, or null when none are active. */
export function strongestActive(items: DiffFinding[] | undefined): Severity | null {
  let best: Severity | null = null;
  for (const f of items ?? []) {
    if (f.muted) continue;
    if (best === null || SEVERITY_RANK[f.severity] > SEVERITY_RANK[best]) best = f.severity;
  }
  return best;
}
