import { EvalAgentNotFound, EvalSkillNotFound } from '../domain/errors.js';
import { detectRegression } from '../domain/regression.js';
import { latestCompletedFull, previousComparable, sparklineRuns, trendPoints } from '../domain/trend.js';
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
  EvalRun,
  OwnerRef,
  Regression,
  RunMetrics,
  RunRecord,
  TrendPoint,
} from '../domain/types.js';
import { casePairs, OWNER_RUNS_LIMIT, RECENT_RUNS_LIMIT } from './eval-runs.service.js';
import { buildAgentConfig, buildSkillConfig, resolveHost } from './owner-config.js';

const DAY_MS = 86_400_000;
/** History pulled for aggregates, independent of the table window. */
const HISTORY_LIMIT = 200;

export interface SparkPoint {
  runId: string;
  recall: number | null;
  precision: number | null;
  groundingPassRate: number | null;
}

export interface RunDeltas {
  recall: number | null;
  precision: number | null;
  groundingPassRate: number | null;
  invalidCitations: number | null;
  casesPassed: number | null;
  costUsd: number | null;
}

export interface OwnerDashboard {
  owner: { kind: OwnerRef['kind']; id: string; name: string; model: string; hostAgent?: { id: string; name: string } };
  currentConfig: { version: number; fingerprint: string; note: string | null };
  confirmedCases: number;
  latest: EvalRun | null;
  /** Null when there is no previous comparable run (AC-36). */
  deltas: RunDeltas | null;
  sparkline: SparkPoint[];
  trend: TrendPoint[];
  regression: Regression | null;
  /** Runs in the window, both scopes, newest first (AC-52). */
  runs: EvalRun[];
}

export interface OwnerCard {
  ownerKind: OwnerRef['kind'];
  ownerId: string;
  name: string;
  model: string;
  lastRun: EvalRun | null;
  lastCompleted: EvalRun | null;
  sparkline: SparkPoint[];
}

export interface WorkspaceDashboard {
  agents: OwnerCard[];
  skills: OwnerCard[];
  recentRuns: EvalRun[];
}

export interface EvalDashboardDeps {
  runs: EvalRunsRepository;
  cases: EvalCasesRepository;
  agents: AgentConfigReader;
  skills: SkillReader;
  skillSettings: SkillEvalSettingsRepository;
  hasher: Hasher;
  clock: Clock;
}

export function toRecord(r: EvalRun): RunRecord {
  const c = r.config;
  return {
    id: r.id,
    scope: r.scope,
    status: r.status,
    startedAt: r.startedAt,
    datasetVersion: r.datasetVersion,
    caseCount: r.caseCount,
    model: c.kind === 'agent' ? c.model : c.hostAgent.model,
    configVersion: c.kind === 'agent' ? c.agentVersion : c.skillVersion,
    fingerprint: c.fingerprint,
    costUsd: r.costUsd,
    costPartial: r.costPartial,
    trials: r.trials,
    metrics: r.metrics,
  };
}

const sparkOf = (runs: EvalRun[]): SparkPoint[] =>
  sparklineRuns(runs.map(toRecord)).map((r) => ({
    runId: r.id,
    recall: r.metrics?.recall ?? null,
    precision: r.metrics?.precision ?? null,
    groundingPassRate: r.metrics?.groundingPassRate ?? null,
  }));

function diff(a: number | null | undefined, b: number | null | undefined): number | null {
  return a === null || a === undefined || b === null || b === undefined ? null : b - a;
}

function deltasOf(base: EvalRun, head: EvalRun): RunDeltas {
  const b: RunMetrics | null = base.metrics;
  const h: RunMetrics | null = head.metrics;
  return {
    recall: diff(b?.recall, h?.recall),
    precision: diff(b?.precision, h?.precision),
    groundingPassRate: diff(b?.groundingPassRate, h?.groundingPassRate),
    invalidCitations: diff(b?.invalidCitations, h?.invalidCitations),
    casesPassed: diff(b?.casesPassed, h?.casesPassed),
    costUsd: diff(base.costUsd, head.costUsd),
  };
}

const newestFirst = (runs: EvalRun[]): EvalRun[] =>
  [...runs].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());

export class EvalDashboardService {
  constructor(private readonly d: EvalDashboardDeps) {}

  /** Dashboard of one owner; aggregates use completed full runs only (AC-52). */
  async forOwner(workspaceId: string, owner: OwnerRef, days: number): Promise<OwnerDashboard> {
    const info = await this.ownerInfo(workspaceId, owner);
    const history = newestFirst(await this.d.runs.listByOwner(workspaceId, owner, undefined, HISTORY_LIMIT));
    const records = history.map(toRecord);
    const since = new Date(this.d.clock.now().getTime() - days * DAY_MS);

    const latestRec = latestCompletedFull(records);
    const latest = latestRec ? (history.find((r) => r.id === latestRec.id) ?? null) : null;
    const prevRec = latestRec ? previousComparable(records, latestRec) : null;
    const previous = prevRec ? (history.find((r) => r.id === prevRec.id) ?? null) : null;

    let regression: Regression | null = null;
    if (latestRec && prevRec && latest && previous) {
      const [lr, pr, lf, pf] = await Promise.all([
        this.d.runs.results(latest.id),
        this.d.runs.results(previous.id),
        this.d.runs.frozenCases(latest.id),
        this.d.runs.frozenCases(previous.id),
      ]);
      regression = detectRegression(latestRec, prevRec, casePairs(pf, lf, pr, lr));
    }

    const confirmed = (await this.d.cases.listByOwner(workspaceId, owner)).filter(
      (c) => c.status === 'confirmed',
    ).length;

    return {
      owner: info.owner,
      currentConfig: info.currentConfig,
      confirmedCases: confirmed,
      latest,
      deltas: latest && previous ? deltasOf(previous, latest) : null,
      sparkline: sparkOf(history),
      trend: trendPoints(records, since),
      regression,
      runs: history.filter((r) => r.startedAt.getTime() >= since.getTime()).slice(0, OWNER_RUNS_LIMIT),
    };
  }

  /** Agent and skill cards (owners with cases only) and the latest runs (AC-42, AC-80). */
  async workspace(workspaceId: string): Promise<WorkspaceDashboard> {
    const agents: OwnerCard[] = [];
    const agentsWithCases = new Set(await this.d.cases.ownersWithCases(workspaceId, 'agent'));
    for (const a of await this.d.agents.listAll(workspaceId)) {
      if (!agentsWithCases.has(a.id)) continue;
      agents.push(await this.card(workspaceId, { kind: 'agent', id: a.id }, a.name, a.model));
    }
    const skills: OwnerCard[] = [];
    for (const id of await this.d.cases.ownersWithCases(workspaceId, 'skill')) {
      const s = await this.d.skills.get(workspaceId, id);
      if (!s) continue;
      const host = await resolveHost(this.d, workspaceId, id);
      skills.push(await this.card(workspaceId, { kind: 'skill', id }, s.name, host?.model ?? ''));
    }
    return { agents, skills, recentRuns: await this.d.runs.listRecent(workspaceId, RECENT_RUNS_LIMIT) };
  }

  private async card(workspaceId: string, owner: OwnerRef, name: string, model: string): Promise<OwnerCard> {
    const history = newestFirst(await this.d.runs.listByOwner(workspaceId, owner, undefined, HISTORY_LIMIT));
    const lastRec = latestCompletedFull(history.map(toRecord));
    return {
      ownerKind: owner.kind,
      ownerId: owner.id,
      name,
      model,
      lastRun: history[0] ?? null,
      lastCompleted: lastRec ? (history.find((r) => r.id === lastRec.id) ?? null) : null,
      sparkline: sparkOf(history),
    };
  }

  private async ownerInfo(
    workspaceId: string,
    owner: OwnerRef,
  ): Promise<Pick<OwnerDashboard, 'owner' | 'currentConfig'>> {
    if (owner.kind === 'agent') {
      const agent = await this.d.agents.get(workspaceId, owner.id);
      if (!agent) throw new EvalAgentNotFound();
      return {
        owner: { kind: 'agent', id: agent.id, name: agent.name, model: agent.model },
        currentConfig: {
          version: agent.version,
          fingerprint: buildAgentConfig(agent, this.d.hasher).fingerprint,
          note: agent.versionNote ?? null,
        },
      };
    }
    const skill = await this.d.skills.get(workspaceId, owner.id);
    if (!skill) throw new EvalSkillNotFound();
    const host = await resolveHost(this.d, workspaceId, owner.id);
    return {
      owner: {
        kind: 'skill',
        id: skill.id,
        name: skill.name,
        model: host?.model ?? '',
        ...(host ? { hostAgent: { id: host.id, name: host.name } } : {}),
      },
      currentConfig: {
        version: skill.version,
        fingerprint: host ? buildSkillConfig(skill, host, this.d.hasher).fingerprint : '',
        note: null,
      },
    };
  }
}
