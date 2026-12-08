/** Pure helpers for the PR detail deep link into Files changed (`?tab=diff&file=<path>&line=<n>`). */

const FOCUS_KEYS = ["file", "line"] as const;

/** URL of the Files changed tab opened on `path` (and `line` when given). Pushed, so Back returns to the previous tab. */
export function fileFocusUrl(repoId: string, number: number | string, path: string, line: number | null): string {
  const base = `/repos/${repoId}/pulls/${number}?tab=diff&file=${encodeURIComponent(path)}`;
  return line != null && Number.isInteger(line) && line > 0 ? `${base}&line=${line}` : base;
}

/** The deep-link target of a query string, or null when `file` is missing or is not one of the PR's files (UT5). */
export function parseFocusParams(
  search: string,
  filePaths: readonly string[],
): { path: string; line: number | null } | null {
  const sp = new URLSearchParams(search);
  const path = sp.get("file");
  if (!path || !filePaths.includes(path)) return null;
  const raw = sp.get("line");
  const line = raw != null && /^\d+$/.test(raw) && Number(raw) > 0 ? Number(raw) : null;
  return { path, line };
}

/** The query string without `file` / `line`; every other parameter (`tab`, `trace`, …) is kept. */
export function withoutFocus(search: string): string {
  const sp = new URLSearchParams(search);
  for (const key of FOCUS_KEYS) sp.delete(key);
  return sp.toString();
}
