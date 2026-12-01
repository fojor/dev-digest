import type { PrBlastRadius, PrHistory } from '@devdigest/shared';
import type { PriorPr } from '../domain/history.js';
import type { BlastView } from '../domain/types.js';

/** Domain view -> API contract (snake_case). */
export function presentBlast(view: BlastView): PrBlastRadius {
  return {
    pr_id: view.prId,
    changed_symbols: view.changedSymbols.map((s) => ({ name: s.name, file: s.file, kind: s.kind })),
    downstream: view.downstream.map((g) => ({
      symbol: g.symbol,
      callers: g.callers.map((c) => ({ name: c.name, file: c.file, line: c.line })),
      endpoints_affected: g.endpoints,
      crons_affected: g.crons,
    })),
    summary: view.summary,
    stats: view.stats,
    degraded: view.degraded,
    reason: view.reason,
    indexed_sha: view.indexedSha,
    max_callers_per_symbol: view.maxCallersPerSymbol,
    facts_by_file: view.factsByFile,
  };
}

export function presentHistory(prs: PriorPr[]): PrHistory {
  return {
    history: prs.map((p) => ({
      pr_number: p.number,
      title: p.title,
      merged_at: p.mergedAt,
      author: p.author,
      files_overlap: p.filesOverlap,
      notes: p.notes,
    })),
  };
}
