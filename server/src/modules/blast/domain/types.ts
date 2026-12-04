/** Plain domain types for the blast read model. No I/O, no Zod. */

export type BlastReason =
  | 'flag_off'
  | 'index_failed'
  | 'index_partial'
  | 'repo_too_large'
  | 'no_data';

/** The slice of the repo-intel index state the gate needs. */
export interface IndexSnapshot {
  status: 'full' | 'partial' | 'degraded' | 'failed';
  lastIndexedSha: string;
  degradedReason?: BlastReason;
}

export interface FileFacts {
  endpoints: string[];
  crons: string[];
}

export interface RawChangedSymbol {
  file: string;
  name: string;
  kind: string;
}

export interface RawCaller {
  file: string;
  symbol: string;
  viaSymbol: string;
  line: number;
  rank: number;
}

/** Structurally compatible with the repo-intel facade's `BlastResult`. */
export interface RawBlast {
  changedSymbols: RawChangedSymbol[];
  callers: RawCaller[];
  impactedEndpoints: string[];
  factsByFile?: Record<string, FileFacts>;
  degraded?: boolean;
  reason?: BlastReason;
  maxCallersPerSymbol?: number;
}

export interface PullRef {
  id: string;
  repoId: string;
  number: number;
  headSha: string;
  owner: string;
  name: string;
}

export interface ChangedFile {
  path: string;
  additions: number;
  deletions: number;
}

export interface BlastCallerView {
  name: string;
  file: string;
  line: number;
  rank: number;
}

export interface DownstreamGroup {
  symbol: string;
  callers: BlastCallerView[];
  endpoints: string[];
  crons: string[];
}

export interface BlastStatsView {
  symbols: number;
  callers: number;
  endpoints: number;
  crons: number;
}

export interface BlastView {
  prId: string;
  changedSymbols: RawChangedSymbol[];
  downstream: DownstreamGroup[];
  stats: BlastStatsView;
  summary: string;
  degraded: boolean;
  reason: BlastReason | null;
  indexedSha: string | null;
  maxCallersPerSymbol: number;
  factsByFile: Record<string, FileFacts>;
}

/** One structured log line per blast read. */
export interface BlastReadLog {
  prId: string;
  repoId: string;
  source: 'index' | 'skipped';
  indexStatus: IndexSnapshot['status'] | 'unknown';
  files: number;
  symbols: number;
  callers: number;
  endpoints: number;
  crons: number;
  degraded: boolean;
  reason: BlastReason | null;
  durationMs: number;
}
