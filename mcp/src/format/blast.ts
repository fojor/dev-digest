import type { PrBlastRadius } from '@devdigest/shared';
import { MAX_RESPONSE_CHARS } from './budget.js';

export const MAX_CHANGED_SYMBOLS = 50;

export const HINT_NO_CALLERS = 'No callers of the changed symbols were found in the index.';

export interface BlastResult {
  repo: string;
  pr_number: number;
  summary: string;
  stats: PrBlastRadius['stats'];
  degraded: boolean;
  reason: PrBlastRadius['reason'];
  indexed_sha: string | null;
  changed_symbols: Array<{ name: string; file: string; kind: string }>;
  changed_symbols_total?: number;
  downstream: PrBlastRadius['downstream'];
  downstream_total?: number;
  truncated?: true;
  hint?: string;
}

/** Same map as the API (`facts_by_file` omitted), plus a hint so a degraded map is not read as "no impact". */
export function toBlastResult(repo: string, prNumber: number, data: PrBlastRadius): BlastResult {
  const symbols = data.changed_symbols.slice(0, MAX_CHANGED_SYMBOLS).map((s) => ({ name: s.name, file: s.file, kind: s.kind }));
  const out: BlastResult = {
    repo,
    pr_number: prNumber,
    summary: data.summary,
    stats: data.stats,
    degraded: data.degraded,
    reason: data.reason,
    indexed_sha: data.indexed_sha,
    changed_symbols: symbols,
    downstream: data.downstream,
  };
  if (data.changed_symbols.length > MAX_CHANGED_SYMBOLS) out.changed_symbols_total = data.changed_symbols.length;
  if (data.degraded) {
    out.hint = `Index is ${data.reason ?? 'no_data'}; the map may be incomplete. Next: resync the repo in the DevDigest UI, then retry.`;
  } else if (data.downstream.length === 0) {
    out.hint = HINT_NO_CALLERS;
  }
  return out;
}

/** Drops trailing (lowest-rank) `downstream` entries until the serialized result fits. */
export function fitBlastToBudget(out: BlastResult, maxChars = MAX_RESPONSE_CHARS): BlastResult {
  if (JSON.stringify(out).length <= maxChars) return out;
  const result: BlastResult = structuredClone(out);
  result.truncated = true;
  result.downstream_total = out.downstream.length;
  while (JSON.stringify(result).length > maxChars && result.downstream.length > 0) result.downstream.pop();
  return result;
}
