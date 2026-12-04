import { PullNotFound } from '../domain/errors.js';
import type { BlastRepository, IndexReader } from '../domain/ports.js';
import {
  degradedOf,
  factsForGroups,
  gateFor,
  groupDownstream,
  statsOf,
  summarize,
} from '../domain/policies.js';
import type { BlastReadLog, BlastView, RawBlast } from '../domain/types.js';

export interface BlastServiceDeps {
  repo: BlastRepository;
  index: IndexReader;
  /** Whether repo-intel is enabled (REPO_INTEL_ENABLED). */
  enabled: boolean;
  log(line: BlastReadLog): void;
  now?(): Date;
}

/**
 * Blast radius read model: reads the ready repo-intel index (never the clone,
 * never a model) and shapes it into groups, stats and a deterministic summary.
 */
export class BlastService {
  constructor(private readonly deps: BlastServiceDeps) {}

  async forPull(workspaceId: string, prId: string): Promise<BlastView> {
    const { repo, index, enabled } = this.deps;
    const now = this.deps.now ?? (() => new Date());
    const started = now().getTime();

    const pull = await repo.findPull(workspaceId, prId);
    if (!pull) throw new PullNotFound();
    const files = (await repo.changedFiles(prId)).map((f) => f.path);
    const state = await index.state(pull.repoId);

    let source: BlastReadLog['source'] = 'skipped';
    let gateReason: ReturnType<typeof gateFor>['reason'] = null;
    let raw: RawBlast = { changedSymbols: [], callers: [], impactedEndpoints: [] };

    if (files.length > 0) {
      const gate = gateFor(state, enabled);
      gateReason = gate.reason;
      if (gate.call) {
        raw = await index.blast(pull.repoId, files);
        source = 'index';
      }
    }

    const { degraded, reason } = degradedOf(gateReason, raw);
    const downstream = groupDownstream(raw);
    const stats = statsOf(raw.changedSymbols, downstream);
    const view: BlastView = {
      prId,
      changedSymbols: raw.changedSymbols,
      downstream,
      stats,
      summary: summarize(stats, degraded),
      degraded,
      reason,
      indexedSha: state.lastIndexedSha || null,
      maxCallersPerSymbol: raw.maxCallersPerSymbol ?? 0,
      factsByFile: factsForGroups(downstream, raw.factsByFile),
    };

    this.deps.log({
      prId,
      repoId: pull.repoId,
      source,
      indexStatus: state.status,
      files: files.length,
      symbols: stats.symbols,
      callers: stats.callers,
      endpoints: stats.endpoints,
      crons: stats.crons,
      degraded,
      reason,
      durationMs: now().getTime() - started,
    });
    return view;
  }
}
