import type { LineRange } from './types.js';

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

/**
 * New-side line ranges of every hunk of a unified-diff patch. Only the numbers of
 * `@@ -a,b +c,d @@` are read; the trailing header text and the hunk bodies are ignored.
 * A deletion-only hunk (`d = 0`) has no new-side range.
 */
export function parseNewSideRanges(patch: string | null): LineRange[] {
  if (!patch) return [];
  const out: LineRange[] = [];
  for (const line of patch.split('\n')) {
    if (!line.startsWith('@@')) continue;
    const m = HUNK.exec(line);
    if (!m) continue;
    const start = Number(m[1]);
    const len = m[2] === undefined ? 1 : Number(m[2]);
    if (len >= 1) out.push({ start, end: start + len - 1 });
  }
  return out;
}

/**
 * Snap a line to the ranges: inside a range → unchanged; otherwise the start of the
 * nearest range (earlier on a tie). No ranges → null.
 */
export function snapLine(line: number, ranges: LineRange[]): number | null {
  if (ranges.length === 0) return null;
  let best: LineRange | null = null;
  let bestDist = Infinity;
  const ordered = [...ranges].sort((a, b) => a.start - b.start);
  for (const r of ordered) {
    if (line >= r.start && line <= r.end) return line;
    const dist = line < r.start ? r.start - line : line - r.end;
    if (dist < bestDist) {
      best = r;
      bestDist = dist;
    }
  }
  return best ? best.start : null;
}
