import {
  EvalAgentNotFound,
  EvalCaseNotFound,
  EvalNoConfirmedCases,
  EvalRunActive,
  EvalRunNotFound,
  EvalSkillNotFound,
} from '../domain/errors.js';
import { assertComparable, compareRuns } from '../domain/comparison.js';
import {
  caseCanonical,
  datasetCanonical,
  datasetVersionLabel,
} from '../domain/fingerprints.js';
import type {
  AgentConfigReader,
  Clock,
  EvalCasesRepository,
  EvalRunsRepository,
  Hasher,
  SkillEvalSettingsRepository,
  SkillReader,
} from '../domain/ports.js';
import type {
  CaseResult,
  CaseStatusPair,
  ComparableRun,
  Comparison,
  EvalCase,
  EvalRun,
  FrozenCase,
  OwnerRef,
  RunConfig,
} from '../domain/types.js';
import { buildAgentConfig, buildSkillConfig, requireHost } from './owner-config.js';

export const OWNER_RUNS_LIMIT = 50;
export const RECENT_RUNS_LIMIT = 20;
const DAY_MS = 86_400_000;

/** What the service needs from the executor; the real one is `RunExecutor`. */
export interface RunLauncher {
  execute(run: EvalRun): Promise<void>;
}

export interface EvalRunsDeps {
  runs: EvalRunsRepository;
  cases: EvalCasesRepository;
  agents: AgentConfigReader;
  skills: SkillReader;
  skillSettings: SkillEvalSettingsRepository;
  hasher: Hasher;
  executor: RunLauncher;
  clock: Clock;
  logError: (err: unknown, ctx: { runId: string }) => void;
}

export interface RunAllResult {
  started: { agentId: string; agentName: string; runId: string }[];
  skipped: {
    agentId: string;
    agentName: string;
    reason: 'disabled' | 'no_confirmed_cases' | 'active_run';
  }[];
}

/** A comparison together with the two runs it was computed from. */
export interface RunComparison {
  comparison: Comparison;
  base: EvalRun;
  head: EvalRun;
}

export interface RunDetail {
  run: EvalRun;
  results: CaseResult[];
}

interface Resolved {
  config: RunConfig;
  configVersion: number;
}

export class EvalRunsService {
  constructor(private readonly d: EvalRunsDeps) {}

  /** Full run over the owner's confirmed cases (AC-15, AC-19, AC-20). */
  async startFull(workspaceId: string, owner: OwnerRef): Promise<EvalRun> {
    const resolved = await this.resolve(workspaceId, owner);
    const confirmed = (await this.d.cases.listByOwner(workspaceId, owner)).filter(
      (c) => c.status === 'confirmed',
    );
    if (confirmed.length === 0) throw new EvalNoConfirmedCases();
    const activeId = await this.d.runs.activeFullRunId(owner);
    if (activeId) throw new EvalRunActive(activeId);
    return this.start(workspaceId, owner, 'full', null, confirmed, resolved);
  }

  /** One case on its own; may run beside a full run of the same owner (AC-50, AC-54, AC-55). */
  async startSingleCase(workspaceId: string, caseId: string): Promise<EvalRun> {
    const c = await this.d.cases.getById(workspaceId, caseId);
    if (!c) throw new EvalCaseNotFound();
    const resolved = await this.resolve(workspaceId, c.owner);
    return this.start(workspaceId, c.owner, 'single_case', c.id, [c], resolved);
  }

  /** Agents only; skills are never started here (AC-24, AC-80). */
  async runAllAgents(workspaceId: string): Promise<RunAllResult> {
    const out: RunAllResult = { started: [], skipped: [] };
    for (const agent of await this.d.agents.listAll(workspaceId)) {
      const base = { agentId: agent.id, agentName: agent.name };
      if (!agent.enabled) {
        out.skipped.push({ ...base, reason: 'disabled' });
        continue;
      }
      try {
        const run = await this.startFull(workspaceId, { kind: 'agent', id: agent.id });
        out.started.push({ ...base, runId: run.id });
      } catch (err) {
        if (err instanceof EvalNoConfirmedCases) out.skipped.push({ ...base, reason: 'no_confirmed_cases' });
        else if (err instanceof EvalRunActive) out.skipped.push({ ...base, reason: 'active_run' });
        else throw err;
      }
    }
    return out;
  }

  /** Boot reaper: queued / running runs left by a dead process become `failed` (AC-23). */
  reapInterrupted(): Promise<number> {
    return this.d.runs.reapInterrupted();
  }

  async get(workspaceId: string, runId: string): Promise<EvalRun> {
    const run = await this.d.runs.getById(workspaceId, runId);
    if (!run) throw new EvalRunNotFound();
    return run;
  }

  async detail(workspaceId: string, runId: string): Promise<RunDetail> {
    const run = await this.get(workspaceId, runId);
    return { run, results: await this.d.runs.results(runId) };
  }

  async listByOwner(workspaceId: string, owner: OwnerRef, days: number): Promise<EvalRun[]> {
    await this.assertOwner(workspaceId, owner);
    const since = new Date(this.d.clock.now().getTime() - days * DAY_MS);
    return this.d.runs.listByOwner(workspaceId, owner, since, OWNER_RUNS_LIMIT);
  }

  recent(workspaceId: string): Promise<EvalRun[]> {
    return this.d.runs.listRecent(workspaceId, RECENT_RUNS_LIMIT);
  }

  /** Compare two completed full runs of one owner (AC-37..AC-40). */
  async compare(workspaceId: string, baseId: string, headId: string): Promise<RunComparison> {
    const [base, head] = await Promise.all([this.get(workspaceId, baseId), this.get(workspaceId, headId)]);
    const toComparable = (r: EvalRun): ComparableRun => ({
      id: r.id,
      owner: r.owner,
      scope: r.scope,
      status: r.status,
      startedAt: r.startedAt,
      datasetVersion: r.datasetVersion,
      metrics: r.metrics,
      costUsd: r.costUsd,
      config: r.config,
    });
    assertComparable(toComparable(base), toComparable(head));

    const [baseFrozen, headFrozen, baseResults, headResults] = await Promise.all([
      this.d.runs.frozenCases(base.id),
      this.d.runs.frozenCases(head.id),
      this.d.runs.results(base.id),
      this.d.runs.results(head.id),
    ]);
    const fps = (cs: FrozenCase[]) => new Map(cs.map((c) => [c.caseId, c.fingerprint]));
    const comparison = compareRuns(
      toComparable(base),
      toComparable(head),
      fps(baseFrozen),
      fps(headFrozen),
      casePairs(baseFrozen, headFrozen, baseResults, headResults),
    );
    return { comparison, base, head };
  }

  // ---------- internals ----------

  private async assertOwner(workspaceId: string, owner: OwnerRef): Promise<void> {
    if (owner.kind === 'agent') {
      if (!(await this.d.agents.get(workspaceId, owner.id))) throw new EvalAgentNotFound();
    } else if (!(await this.d.skills.get(workspaceId, owner.id))) {
      throw new EvalSkillNotFound();
    }
  }

  /** Frozen config + fingerprint of the owner as it is right now (AC-16, AC-79). */
  private async resolve(workspaceId: string, owner: OwnerRef): Promise<Resolved> {
    if (owner.kind === 'agent') {
      const agent = await this.d.agents.get(workspaceId, owner.id);
      if (!agent) throw new EvalAgentNotFound();
      return { config: buildAgentConfig(agent, this.d.hasher), configVersion: agent.version };
    }
    const skill = await this.d.skills.get(workspaceId, owner.id);
    if (!skill) throw new EvalSkillNotFound();
    const host = await requireHost(this.d, workspaceId, owner.id);
    return { config: buildSkillConfig(skill, host, this.d.hasher), configVersion: skill.version };
  }

  private async start(
    workspaceId: string,
    owner: OwnerRef,
    scope: 'full' | 'single_case',
    caseId: string | null,
    cases: EvalCase[],
    resolved: Resolved,
  ): Promise<EvalRun> {
    const frozen: FrozenCase[] = cases.map((c, position) => ({
      caseId: c.id,
      caseName: c.name,
      position,
      input: structuredClone(c.input),
      expectations: structuredClone(c.expectations),
      fingerprint: this.d.hasher.hash(caseCanonical(c)),
    }));
    const datasetVersion = datasetVersionLabel(
      this.d.hasher.hash(
        datasetCanonical(cases.map((c) => ({ id: c.id, input: c.input, expectations: c.expectations }))),
      ),
    );
    const res = await this.d.runs.createFrozenRun(
      {
        workspaceId,
        owner,
        scope,
        caseId,
        datasetVersion,
        config: resolved.config,
        configVersion: resolved.configVersion,
      },
      frozen,
    );
    if ('conflict' in res) throw new EvalRunActive(res.conflict);

    // Fire and forget; the executor never throws, but a stray rejection must still be recorded.
    const run = res.run;
    void this.d.executor.execute(run).catch((err: unknown) => this.d.logError(err, { runId: run.id }));
    return run;
  }
}

/** Per-case status of base vs head, joined by case id (head order, then removed cases). */
function casePairs(
  baseFrozen: FrozenCase[],
  headFrozen: FrozenCase[],
  baseResults: CaseResult[],
  headResults: CaseResult[],
): CaseStatusPair[] {
  const status = (rs: CaseResult[]) => {
    const m = new Map<string, 'passed' | 'failed' | 'errored'>();
    for (const r of rs) {
      if (r.caseId && r.status !== 'pending') m.set(r.caseId, r.status);
    }
    return m;
  };
  const b = status(baseResults);
  const h = status(headResults);
  const names = new Map<string, string>();
  for (const c of [...baseFrozen, ...headFrozen]) names.set(c.caseId, c.caseName);
  for (const r of [...baseResults, ...headResults]) {
    if (r.caseId && !names.has(r.caseId)) names.set(r.caseId, r.caseName);
  }
  return [...names].map(([caseId, caseName]) => ({
    caseId,
    caseName,
    base: b.get(caseId) ?? null,
    head: h.get(caseId) ?? null,
  }));
}

export { casePairs };
