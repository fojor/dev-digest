import type {
  BlastReason,
  BlastStatsView,
  DownstreamGroup,
  FileFacts,
  IndexSnapshot,
  RawBlast,
  RawChangedSymbol,
} from './types.js';

const TEST_DIR = /(^|\/)test\//;

const TEST_FILE = /\.test\.tsx?$/;

/** A test path: has a `test/` segment or ends with `.test.ts` / `.test.tsx` (covers `.it.test.ts`). */
export function isTestPath(path: string): boolean {
  return TEST_DIR.test(path) || TEST_FILE.test(path);
}

/**
 * Index gate: whether the facade may be called, and the degraded reason that
 * applies before any data is read. `partial` still calls (data + badge).
 */
export function gateFor(
  state: Pick<IndexSnapshot, 'status' | 'degradedReason'>,
  enabled: boolean,
): { call: boolean; reason: BlastReason | null } {
  if (!enabled) return { call: false, reason: 'flag_off' };
  switch (state.status) {
    case 'full':
      return { call: true, reason: null };
    case 'partial':
      return { call: true, reason: 'index_partial' };
    case 'failed':
      return { call: false, reason: 'index_failed' };
    default:
      return { call: false, reason: state.degradedReason ?? 'no_data' };
  }
}

/** Final degraded flag + reason: the gate reason wins, then the facade's own. */
export function degradedOf(
  gateReason: BlastReason | null,
  raw: Pick<RawBlast, 'degraded' | 'reason'>,
): { degraded: boolean; reason: BlastReason | null } {
  const degraded = gateReason !== null || raw.degraded === true;
  const reason = gateReason ?? (raw.degraded ? (raw.reason ?? 'no_data') : null);
  return { degraded, reason };
}

/**
 * Flat callers -> groups per changed symbol. Test-file callers are dropped
 * first (so their endpoints/crons are never attributed), then callers living in
 * a file that declares the same-named changed symbol, then duplicates.
 */
export function groupDownstream(raw: RawBlast): DownstreamGroup[] {
  const declaring = new Set(raw.changedSymbols.map((s) => `${s.name}\u0000${s.file}`));
  const facts = raw.factsByFile ?? {};
  const bySymbol = new Map<string, DownstreamGroup['callers']>();
  const seen = new Set<string>();

  for (const c of raw.callers) {
    if (isTestPath(c.file)) continue;
    if (declaring.has(`${c.viaSymbol}\u0000${c.file}`)) continue;
    const key = `${c.viaSymbol}\u0000${c.file}\u0000${c.line}\u0000${c.symbol}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = bySymbol.get(c.viaSymbol) ?? [];
    list.push({ name: c.symbol, file: c.file, line: c.line, rank: c.rank });
    bySymbol.set(c.viaSymbol, list);
  }

  const groups: DownstreamGroup[] = [];
  for (const [symbol, all] of bySymbol) {
    const sorted = [...all].sort(
      (a, b) => b.rank - a.rank || a.file.localeCompare(b.file) || a.line - b.line,
    );
    const cap = raw.maxCallersPerSymbol;
    const callers = cap && cap > 0 ? sorted.slice(0, cap) : sorted;
    const endpoints: string[] = [];
    const crons: string[] = [];
    for (const c of callers) {
      const f: FileFacts | undefined = facts[c.file];
      if (!f) continue;
      for (const e of f.endpoints) if (!endpoints.includes(e)) endpoints.push(e);
      for (const cr of f.crons) if (!crons.includes(cr)) crons.push(cr);
    }
    groups.push({ symbol, callers, endpoints, crons });
  }

  const maxRank = (g: DownstreamGroup) => Math.max(...g.callers.map((c) => c.rank));
  return groups.sort(
    (a, b) =>
      maxRank(b) - maxRank(a) || b.callers.length - a.callers.length || a.symbol.localeCompare(b.symbol),
  );
}

/** Facts only for the caller files that survived grouping (no test-file noise). */
export function factsForGroups(
  groups: DownstreamGroup[],
  factsByFile: Record<string, FileFacts> | undefined,
): Record<string, FileFacts> {
  const out: Record<string, FileFacts> = {};
  for (const g of groups) {
    for (const c of g.callers) {
      const f = factsByFile?.[c.file];
      if (f) out[c.file] = f;
    }
  }
  return out;
}

export function statsOf(
  changedSymbols: RawChangedSymbol[],
  groups: DownstreamGroup[],
): BlastStatsView {
  return {
    symbols: changedSymbols.length,
    callers: groups.reduce((n, g) => n + g.callers.length, 0),
    endpoints: new Set(groups.flatMap((g) => g.endpoints)).size,
    crons: new Set(groups.flatMap((g) => g.crons)).size,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function summarize(stats: BlastStatsView, degraded: boolean): string {
  const text =
    `${plural(stats.symbols, 'changed symbol', 'changed symbols')} → ` +
    `${plural(stats.callers, 'caller', 'callers')}, ` +
    `${plural(stats.endpoints, 'endpoint', 'endpoints')}, ` +
    plural(stats.crons, 'cron', 'crons');
  return degraded && stats.symbols > 0 ? `${text} (index partial)` : text;
}
