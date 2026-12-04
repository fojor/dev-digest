import type { ConventionsResult } from './conventions.js';
import type { FindingRow, RunResult } from './findings.js';

export const MAX_RESPONSE_CHARS = 30_000;

type Holder = { next_offset?: number | null };
type Marked = { truncated?: true };

/**
 * Sets `truncated`, then drops rows from the last holder that still has any until the final
 * serialized size (markers and new `next_offset` values included) is within `maxChars`.
 * `next_offset` of a trimmed holder = `offset + rows kept`.
 */
function trim<T extends Marked, H extends Holder>(
  out: T,
  holders: H[],
  rows: (holder: H) => unknown[] | undefined,
  maxChars: number,
  offset: number,
): T {
  out.truncated = true;
  while (JSON.stringify(out).length > maxChars) {
    let trimmed = false;
    for (let i = holders.length - 1; i >= 0; i--) {
      const holder = holders[i];
      const list = holder && rows(holder);
      if (holder && list && list.length > 0) {
        list.pop();
        holder.next_offset = offset + list.length;
        trimmed = true;
        break;
      }
    }
    if (!trimmed) break;
  }
  return out;
}

type FindingsBudgeted = { runs?: RunResult[]; findings?: FindingRow[]; next_offset?: number | null };

/**
 * Keeps a serialized findings result within `maxChars` (hard limit, markers included) by
 * dropping finding rows from the end (last run first). Affected runs get `next_offset`; the
 * result gets `truncated: true`. `offset` is the paging offset applied to every run. Returns
 * the input untouched when it already fits, otherwise a trimmed copy.
 */
export function fitToBudget<T extends FindingsBudgeted>(
  result: T,
  maxChars = MAX_RESPONSE_CHARS,
  offset = 0,
): T & Marked {
  if (JSON.stringify(result).length <= maxChars) return result;
  const out: T & Marked = structuredClone(result);
  const holders: Array<Pick<RunResult, 'findings' | 'next_offset'>> = out.runs ?? [out];
  return trim(out, holders, (h) => h.findings, maxChars, offset);
}

/** Same hard budget for `get_conventions`: drops trailing conventions, sets `next_offset`. */
export function fitConventionsToBudget<T extends Pick<ConventionsResult, 'conventions' | 'next_offset'>>(
  result: T,
  maxChars = MAX_RESPONSE_CHARS,
  offset = 0,
): T & Marked {
  if (JSON.stringify(result).length <= maxChars) return result;
  const out: T & Marked = structuredClone(result);
  return trim(out, [out], (h) => h.conventions, maxChars, offset);
}
