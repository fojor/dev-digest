import type { ChangedFile } from './types.js';

export const MAX_HISTORY_PATHS = 10;
export const HISTORY_COMMITS_PER_PATH = 10;
export const MAX_PRIOR_PRS = 5;
export const NOTES_MAX_CHARS = 240;

export interface MergedPull {
  number: number;
  title: string;
  author: string;
  mergedAt: string | null;
  body: string | null;
}

/** Structurally compatible with the GitHub port's `PathPullHistory`. */
export interface PathHistory {
  path: string;
  pulls: MergedPull[];
}

export interface PriorPr {
  number: number;
  title: string;
  author: string;
  mergedAt: string;
  filesOverlap: string[];
  notes: string;
}

/**
 * Paths to ask GitHub about: files that existed before this PR (they have
 * deletions) first, because a file the PR creates has no prior history; then
 * by churn (additions + deletions), ties by path.
 */
export function pickHistoryPaths(files: ChangedFile[]): string[] {
  const existed = (f: ChangedFile) => (f.deletions > 0 ? 1 : 0);
  return [...files]
    .sort(
      (a, b) =>
        existed(b) - existed(a) ||
        b.additions + b.deletions - (a.additions + a.deletions) ||
        a.path.localeCompare(b.path),
    )
    .slice(0, MAX_HISTORY_PATHS)
    .map((f) => f.path);
}

/** First non-empty paragraph of a PR body, stripped of comments, images, tags and headings, capped. */
export function noteExcerpt(body: string | null): string {
  if (!body) return '';
  const cleaned = body
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/<[^>]*>/g, '')
    // Markdown headings ("## What & why") say nothing about the change itself.
    .replace(/^ {0,3}#{1,6}(\s.*)?$/gm, '');
  for (const paragraph of cleaned.split(/\r?\n\s*\r?\n/)) {
    const text = paragraph.replace(/\s+/g, ' ').trim();
    // Skip empty paragraphs and bare links (e.g. an attached demo video URL).
    if (!text || /^(https?:\/\/\S+\s*)+$/.test(text)) continue;
    return text.length > NOTES_MAX_CHARS ? `${text.slice(0, NOTES_MAX_CHARS - 1)}…` : text;
  }
  return '';
}

/** Merge per-path pulls by number; merged and not-current only; newest first; capped. */
export function buildHistory(perPath: PathHistory[], currentNumber: number): PriorPr[] {
  const byNumber = new Map<number, PriorPr>();
  for (const { path, pulls } of perPath) {
    for (const pr of pulls) {
      if (pr.mergedAt === null || pr.number === currentNumber) continue;
      const existing = byNumber.get(pr.number);
      if (existing) {
        if (!existing.filesOverlap.includes(path)) existing.filesOverlap.push(path);
        continue;
      }
      byNumber.set(pr.number, {
        number: pr.number,
        title: pr.title,
        author: pr.author,
        mergedAt: pr.mergedAt,
        filesOverlap: [path],
        notes: noteExcerpt(pr.body),
      });
    }
  }
  return [...byNumber.values()]
    .map((p) => ({ ...p, filesOverlap: [...p.filesOverlap].sort() }))
    .sort((a, b) => b.mergedAt.localeCompare(a.mergedAt) || b.number - a.number)
    .slice(0, MAX_PRIOR_PRS);
}
