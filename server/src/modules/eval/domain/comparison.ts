import { EvalRunsNotComparable } from './errors.js';
import type {
  CaseStatusPair,
  ComparableRun,
  Comparison,
  ConfigDiff,
  MetricDeltas,
  RunConfig,
} from './types.js';

/** Throws unless both runs are completed full runs of the same owner (AC-39). */
export function assertComparable(a: ComparableRun, b: ComparableRun): void {
  if (a.owner.kind !== b.owner.kind || a.owner.id !== b.owner.id) {
    throw new EvalRunsNotComparable('different owners');
  }
  if (a.scope !== 'full' || b.scope !== 'full') throw new EvalRunsNotComparable('single-case run');
  if (a.status !== 'completed' || b.status !== 'completed') {
    throw new EvalRunsNotComparable('run is not completed');
  }
}

function delta(base: number | null | undefined, head: number | null | undefined): number | null {
  if (base === null || base === undefined || head === null || head === undefined) return null;
  return head - base;
}

function metricDeltas(base: ComparableRun, head: ComparableRun): MetricDeltas {
  const b = base.metrics;
  const h = head.metrics;
  return {
    recall: delta(b?.recall, h?.recall),
    precision: delta(b?.precision, h?.precision),
    groundingPassRate: delta(b?.groundingPassRate, h?.groundingPassRate),
    invalidCitations: delta(b?.invalidCitations, h?.invalidCitations),
    casesPassed: delta(b?.casesPassed, h?.casesPassed),
    costUsd: delta(base.costUsd, head.costUsd),
  };
}

interface Flat {
  systemPrompt: string;
  model: string;
  provider: string;
  strategy: string;
  skills: { id: string; name: string; version: number }[];
}

/** A skill run compares its host agent's settings; the skill itself is its one "skill". */
function flatten(cfg: RunConfig): Flat {
  if (cfg.kind === 'agent') return cfg;
  return {
    systemPrompt: cfg.hostAgent.systemPrompt,
    model: cfg.hostAgent.model,
    provider: cfg.hostAgent.provider,
    strategy: cfg.hostAgent.strategy,
    skills: [{ id: cfg.skillId, name: cfg.skillId, version: cfg.skillVersion }],
  };
}

export function configDiff(base: RunConfig, head: RunConfig): ConfigDiff {
  const b = flatten(base);
  const h = flatten(head);
  const baseById = new Map(b.skills.map((s) => [s.id, s]));
  const headById = new Map(h.skills.map((s) => [s.id, s]));
  return {
    systemPromptChanged: b.systemPrompt !== h.systemPrompt,
    modelChanged: b.model !== h.model,
    providerChanged: b.provider !== h.provider,
    strategyChanged: b.strategy !== h.strategy,
    skillsAdded: h.skills.filter((s) => !baseById.has(s.id)).map((s) => ({ id: s.id, name: s.name })),
    skillsRemoved: b.skills.filter((s) => !headById.has(s.id)).map((s) => ({ id: s.id, name: s.name })),
    skillsVersionChanged: h.skills
      .filter((s) => baseById.has(s.id) && baseById.get(s.id)!.version !== s.version)
      .map((s) => ({ id: s.id, name: s.name, from: baseById.get(s.id)!.version, to: s.version })),
  };
}

/**
 * Compare two runs, ordered older -> newer by `startedAt` (AC-37..AC-40).
 * `*CaseFingerprints` map case id -> content fingerprint of the frozen case.
 * `caseStatuses` is only reported when the dataset versions are equal.
 */
export function compareRuns(
  a: ComparableRun,
  b: ComparableRun,
  aCaseFingerprints: ReadonlyMap<string, string>,
  bCaseFingerprints: ReadonlyMap<string, string>,
  caseStatuses: readonly CaseStatusPair[],
): Comparison {
  assertComparable(a, b);
  const swap = a.startedAt.getTime() > b.startedAt.getTime();
  const [base, head] = swap ? [b, a] : [a, b];
  const [baseFps, headFps] = swap ? [bCaseFingerprints, aCaseFingerprints] : [aCaseFingerprints, bCaseFingerprints];

  let added = 0;
  let removed = 0;
  let changed = 0;
  for (const [id, fp] of headFps) {
    const before = baseFps.get(id);
    if (before === undefined) added++;
    else if (before !== fp) changed++;
  }
  for (const id of baseFps.keys()) if (!headFps.has(id)) removed++;

  const sameDataset = base.datasetVersion === head.datasetVersion;
  const pairs = swap ? caseStatuses.map((c) => ({ ...c, base: c.head, head: c.base })) : [...caseStatuses];
  return {
    baseRunId: base.id,
    headRunId: head.id,
    sameDataset,
    datasetDiff: { added, removed, changed },
    metricDeltas: metricDeltas(base, head),
    configDiff: configDiff(base.config, head.config),
    caseChanges: sameDataset ? pairs.filter((c) => c.base !== c.head) : [],
  };
}
