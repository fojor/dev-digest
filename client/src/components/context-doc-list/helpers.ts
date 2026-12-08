import type { AttachedContextDoc, ContextDoc, InheritedContextDoc } from "@devdigest/shared";
import type { ContextDocRow } from "./types";

/**
 * Rows of the list: own attached (saved order) → inherited via skills (once,
 * read-only) → every other listed doc by path. Attached paths missing from the
 * listing are kept as rows so they can be seen and unticked.
 */
export function orderRows(
  listing: ContextDoc[],
  attached: AttachedContextDoc[],
  inherited: InheritedContextDoc[] = [],
): ContextDocRow[] {
  const byPath = new Map(listing.map((d) => [d.path, d]));
  const info = (path: string) => {
    const doc = byPath.get(path);
    return { type: doc?.type ?? ("other" as const), tokens: doc?.tokens ?? null };
  };
  const seen = new Set<string>();
  const rows: ContextDocRow[] = [];
  for (const a of attached) {
    if (seen.has(a.path)) continue;
    seen.add(a.path);
    rows.push({ path: a.path, ...info(a.path), attached: true, readOnly: false, state: a.state });
  }
  for (const i of inherited) {
    if (seen.has(i.path)) continue;
    seen.add(i.path);
    rows.push({ path: i.path, ...info(i.path), attached: true, readOnly: true, via: i.skill_name, state: i.state });
  }
  const rest = listing
    .filter((d) => !seen.has(d.path))
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((d): ContextDocRow => ({ path: d.path, type: d.type, tokens: d.tokens, attached: false, readOnly: false, state: "ok" }));
  return [...rows, ...rest];
}

/** Move the row at `from` to `to` (clamped). Returns the same array when nothing moves. */
export function moveRow<T>(rows: T[], from: number, to: number): T[] {
  const target = Math.max(0, Math.min(rows.length - 1, to));
  if (from === target || from < 0 || from >= rows.length) return rows;
  const next = [...rows];
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item!);
  return next;
}

/** Tick / untick an own row; read-only (inherited) rows never change. */
export function toggleAttached(rows: ContextDocRow[], path: string): ContextDocRow[] {
  return rows.map((r) => (r.path === path && !r.readOnly ? { ...r, attached: !r.attached } : r));
}

/** Own attached paths in row order — the payload (inherited rows are not ours). */
export function attachedPaths(rows: ContextDocRow[]): string[] {
  return rows.filter((r) => r.attached && !r.readOnly).map((r) => r.path);
}

export function filterRows(rows: ContextDocRow[], query: string): ContextDocRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) => r.path.toLowerCase().includes(q));
}

/** Newly ticked paths go to the end of the attached order. */
export function toggledPaths(rows: ContextDocRow[], path: string): string[] {
  const current = attachedPaths(rows);
  if (current.includes(path)) return current.filter((p) => p !== path);
  const row = rows.find((r) => r.path === path);
  return row && !row.readOnly ? [...current, path] : current;
}

/** Split a repo-relative path into its file name and the folder prefix with a trailing slash ("" at the root). */
export function splitPath(path: string): { name: string; folder: string } {
  const i = path.lastIndexOf("/");
  return i < 0 ? { name: path, folder: "" } : { name: path.slice(i + 1), folder: path.slice(0, i + 1) };
}
