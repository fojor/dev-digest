import { createHash } from 'node:crypto';
import type {
  AgentConfigReader,
  AgentConfigSource,
  EvalCasesRepository,
  EvalRunsRepository,
  Hasher,
  SkillEvalSettingsRepository,
  SkillSource,
} from '../../src/modules/eval/domain/ports.js';
import type {
  CaseResult,
  EvalCase,
  EvalRun,
  Expectation,
  FrozenCase,
  OwnerRef,
} from '../../src/modules/eval/domain/types.js';

export const hasher: Hasher = { hash: (t) => createHash('sha256').update(t).digest('hex') };

export const clock = (iso = '2026-01-10T00:00:00Z') => {
  let t = new Date(iso).getTime();
  return {
    now: () => new Date(t),
    advance: (ms: number) => {
      t += ms;
    },
  };
};

export const DIFF = `diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,3 +1,4 @@\n a\n+b\n c\n d\n`;

export const mustFind = (over: Partial<Expectation> = {}): Expectation => ({
  kind: 'must_find',
  file: 'src/a.ts',
  startLine: 2,
  endLine: 2,
  ...over,
});

export function evalCase(id: string, owner: OwnerRef, over: Partial<EvalCase> = {}): EvalCase {
  return {
    id,
    workspaceId: 'w',
    owner,
    name: `case-${id}`,
    status: 'confirmed',
    input: {
      diff: DIFF,
      files: ['src/a.ts'],
      meta: { repo: 'o/n', prNumber: 1, title: 'PR', base: 'main', headSha: 'abc' },
    },
    expectations: [mustFind()],
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...over,
  };
}

export function agentSource(id: string, over: Partial<AgentConfigSource> = {}): AgentConfigSource {
  return {
    id,
    name: `Agent ${id}`,
    version: 3,
    enabled: true,
    provider: 'openrouter',
    model: 'm1',
    strategy: 'auto',
    systemPrompt: 'review carefully',
    skills: [],
    versionNote: null,
    ...over,
  };
}

export function agentsReader(list: AgentConfigSource[]): AgentConfigReader & { list: AgentConfigSource[] } {
  return {
    list,
    get: async (_ws, id) => list.find((a) => a.id === id),
    listEnabled: async () => list.filter((a) => a.enabled),
    listAll: async () => list,
    listHostingSkill: async (_ws, skillId) => list.filter((a) => a.skills.some((s) => s.id === skillId)),
    exists: async (_ws, id) => list.some((a) => a.id === id),
  };
}

export function skillsReader(list: SkillSource[]) {
  return { list, get: async (_ws: string, id: string) => list.find((s) => s.id === id) };
}

export function casesRepo(initial: EvalCase[]): EvalCasesRepository & { items: EvalCase[] } {
  const items = [...initial];
  return {
    items,
    create: async () => {
      throw new Error('not used');
    },
    getById: async (_ws, id) => items.find((c) => c.id === id),
    listByOwner: async (_ws, o) => items.filter((c) => c.owner.kind === o.kind && c.owner.id === o.id),
    update: async () => undefined,
    delete: async () => false,
    linksForFindings: async () => [],
    lastResults: async () => new Map(),
    ownersWithCases: async (_ws, kind) => [
      ...new Set(items.filter((c) => c.owner.kind === kind).map((c) => c.owner.id)),
    ],
  };
}

export function skillSettings(initial: Record<string, string | null> = {}): SkillEvalSettingsRepository {
  const m = { ...initial };
  return {
    getHostAgentId: async (id) => m[id] ?? null,
    setHostAgentId: async (id, host) => {
      m[id] = host;
    },
  };
}

/** In-memory runs repository; `dropRun` simulates the owner being deleted (cascade, D11). */
export class FakeRunsRepo implements EvalRunsRepository {
  runs = new Map<string, EvalRun>();
  frozen = new Map<string, FrozenCase[]>();
  saved = new Map<string, CaseResult[]>();
  calls: string[] = [];
  createCalls = 0;
  private seq = 0;
  /** Called after each executor write; lets a test delete the run mid-flight. */
  onWrite?: (name: string, runId: string) => void;

  constructor(private readonly clk = clock()) {}

  dropRun(id: string) {
    this.runs.delete(id);
  }

  async createFrozenRun(
    input: Parameters<EvalRunsRepository['createFrozenRun']>[0],
    cases: FrozenCase[],
  ) {
    this.createCalls++;
    for (const r of this.runs.values()) {
      if (r.status !== 'queued' && r.status !== 'running') continue;
      if (input.scope === 'full' && r.scope === 'full' && r.owner.id === input.owner.id) {
        return { conflict: r.id };
      }
      if (input.scope === 'single_case' && r.scope === 'single_case' && r.caseId === input.caseId) {
        return { conflict: r.id };
      }
    }
    const run: EvalRun = {
      id: `run${++this.seq}`,
      workspaceId: input.workspaceId,
      owner: input.owner,
      scope: input.scope,
      caseId: input.caseId,
      status: 'queued',
      startedAt: this.clk.now(),
      durationMs: null,
      progress: { done: 0, total: cases.length },
      datasetVersion: input.datasetVersion,
      caseCount: cases.length,
      config: input.config,
      metrics: null,
      costUsd: null,
      costPartial: false,
      trials: 1,
    };
    this.runs.set(run.id, run);
    this.frozen.set(run.id, cases);
    this.saved.set(run.id, []);
    return { run };
  }
  async getById(_ws: string, id: string) {
    return this.runs.get(id);
  }
  async listByOwner(_ws: string, o: OwnerRef, since?: Date, limit = 50) {
    return [...this.runs.values()]
      .filter((r) => r.owner.kind === o.kind && r.owner.id === o.id)
      .filter((r) => !since || r.startedAt >= since)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
      .slice(0, limit);
  }
  async listRecent(_ws: string, limit: number) {
    return [...this.runs.values()].slice(0, limit);
  }
  async results(runId: string) {
    return this.saved.get(runId) ?? [];
  }
  async frozenCases(runId: string) {
    return this.frozen.get(runId) ?? [];
  }
  async activeFullRunId(o: OwnerRef) {
    return [...this.runs.values()].find(
      (r) => r.scope === 'full' && r.owner.id === o.id && (r.status === 'queued' || r.status === 'running'),
    )?.id;
  }

  private touch(name: string, runId: string): EvalRun | undefined {
    this.calls.push(name);
    const run = this.runs.get(runId);
    if (run) this.onWrite?.(name, runId);
    return run;
  }
  async markRunning(runId: string) {
    const run = this.runs.get(runId);
    this.calls.push('markRunning');
    if (!run) return false;
    run.status = 'running';
    this.onWrite?.('markRunning', runId);
    return true;
  }
  async saveCaseResult(runId: string, result: CaseResult, done: number) {
    const run = this.runs.get(runId);
    this.calls.push('saveCaseResult');
    if (!run) return false;
    this.saved.get(runId)!.push(result);
    run.progress = { done, total: run.progress.total };
    this.onWrite?.('saveCaseResult', runId);
    return true;
  }
  async complete(
    runId: string,
    status: 'completed' | 'failed',
    metrics: NonNullable<EvalRun['metrics']>,
    cost: { costUsd: number | null; partial: boolean },
    error?: string,
  ) {
    const run = this.touch('complete', runId);
    if (!run) return false;
    Object.assign(run, { status, metrics, costUsd: cost.costUsd, costPartial: cost.partial, error });
    return true;
  }
  async fail(runId: string, error: string) {
    const run = this.touch('fail', runId);
    if (!run) return false;
    Object.assign(run, { status: 'failed', error });
    return true;
  }
  async reapInterrupted() {
    let n = 0;
    for (const r of this.runs.values()) {
      if (r.status === 'queued' || r.status === 'running') {
        Object.assign(r, { status: 'failed', error: 'interrupted' });
        n++;
      }
    }
    return n;
  }
}
