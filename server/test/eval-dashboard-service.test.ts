import { describe, it, expect } from 'vitest';
import { EvalDashboardService } from '../src/modules/eval/application/eval-dashboard.service.js';
import { buildAgentConfig } from '../src/modules/eval/application/owner-config.js';
import type { CaseResult, EvalRun, RunMetrics } from '../src/modules/eval/domain/types.js';
import {
  FakeRunsRepo,
  agentSource,
  agentsReader,
  casesRepo,
  clock,
  evalCase,
  hasher,
  skillSettings,
  skillsReader,
} from './helpers/eval-fakes.js';

const A = { kind: 'agent', id: 'a1' } as const;
const S = { kind: 'skill', id: 'sk1' } as const;
const NOW = '2026-01-10T00:00:00Z';

const metrics = (recall: number | null, over: Partial<RunMetrics> = {}): RunMetrics => ({
  recall,
  precision: 0.8,
  groundingPassRate: 1,
  invalidCitations: 0,
  casesPassed: 3,
  casesTotal: 4,
  casesErrored: 0,
  tp: 3,
  fpMustNotFlag: 0,
  fpUnlabelled: 1,
  duplicates: 0,
  ...over,
});

function setup(opts: { note?: string | null } = {}) {
  const clk = clock(NOW);
  const runs = new FakeRunsRepo(clk);
  const agent = agentSource('a1', { versionNote: opts.note ?? null });
  const config = buildAgentConfig(agent, hasher);
  let n = 0;
  const add = (over: Partial<EvalRun> & { daysAgo: number }): EvalRun => {
    const { daysAgo, ...rest } = over;
    const run: EvalRun = {
      id: `r${++n}`,
      workspaceId: 'w',
      owner: A,
      scope: 'full',
      caseId: null,
      status: 'completed',
      startedAt: new Date(new Date(NOW).getTime() - daysAgo * 86_400_000),
      durationMs: 1,
      progress: { done: 4, total: 4 },
      datasetVersion: 'ds-aaaaaa',
      caseCount: 4,
      config,
      metrics: metrics(0.5),
      costUsd: 0.1,
      costPartial: false,
      trials: 1,
      ...rest,
    };
    runs.runs.set(run.id, run);
    runs.frozen.set(run.id, []);
    runs.saved.set(run.id, []);
    return run;
  };
  const cases = casesRepo([evalCase('c1', A), evalCase('k1', S)]);
  const service = new EvalDashboardService({
    runs,
    cases,
    agents: agentsReader([agent, agentSource('a2', { name: 'Other' })]),
    skills: skillsReader([{ id: 'sk1', name: 'Skill', version: 1, body: 'b' }]),
    skillSettings: skillSettings({ sk1: 'a1' }),
    hasher,
    clock: clk,
  });
  return { service, runs, add };
}

describe('EvalDashboardService.forOwner', () => {
  it('AC-36: deltas only against the previous completed full run with the same dataset', async () => {
    const { service, add } = setup();
    add({ daysAgo: 3, metrics: metrics(0.5) });
    add({ daysAgo: 1, metrics: metrics(0.8) });
    const d = await service.forOwner('w', A, 30);
    expect(d.latest!.id).toBe('r2');
    expect(d.deltas!.recall).toBeCloseTo(0.3);
  });

  it('AC-36: null deltas when the previous run has another dataset or none exists', async () => {
    const one = setup();
    one.add({ daysAgo: 1 });
    expect((await one.service.forOwner('w', A, 30)).deltas).toBeNull();

    const other = setup();
    other.add({ daysAgo: 3, datasetVersion: 'ds-bbbbbb' });
    other.add({ daysAgo: 1 });
    expect((await other.service.forOwner('w', A, 30)).deltas).toBeNull();
  });

  it('AC-52: single-case runs are excluded from latest, deltas, trend, sparkline and regression', async () => {
    const { service, add } = setup();
    add({ daysAgo: 3, metrics: metrics(0.5) });
    add({ daysAgo: 2, metrics: metrics(0.9) });
    add({ daysAgo: 0, scope: 'single_case', caseId: 'c1', metrics: metrics(0) });
    const d = await service.forOwner('w', A, 30);
    expect(d.latest!.id).toBe('r2');
    expect(d.trend.map((t) => t.runId)).toEqual(['r1', 'r2']);
    expect(d.sparkline.map((s) => s.runId)).toEqual(['r1', 'r2']);
    expect(d.regression).toBeNull();
    expect(d.runs).toHaveLength(3); // the history table lists both scopes
  });

  it('AC-68: sparkline holds at most 10 runs of the latest dataset', async () => {
    const { service, add } = setup();
    add({ daysAgo: 20, datasetVersion: 'ds-old000' });
    for (let i = 0; i < 12; i++) add({ daysAgo: 12 - i });
    const d = await service.forOwner('w', A, 30);
    expect(d.sparkline).toHaveLength(10);
  });

  it('AC-60: regression carries newly failing cases and both run ids', async () => {
    const { service, runs, add } = setup();
    const prev = add({ daysAgo: 3, metrics: metrics(0.9) });
    const head = add({ daysAgo: 1, metrics: metrics(0.5) });
    const result = (status: CaseResult['status']): CaseResult => ({
      caseId: 'c1',
      caseName: 'c1',
      position: 0,
      status,
      expectations: [],
      findings: [],
      dropped: [],
      durationMs: 1,
      tokensIn: 1,
      tokensOut: 1,
      costUsd: 0,
    });
    runs.saved.set(prev.id, [result('passed')]);
    runs.saved.set(head.id, [result('failed')]);
    const d = await service.forOwner('w', A, 30);
    expect(d.regression).toMatchObject({ baseRunId: prev.id, headRunId: head.id, newlyFailingCases: 1 });
    expect(d.regression!.regressed.map((m) => m.metric)).toContain('recall');
  });

  it('AC-73: current_config carries the current version note', async () => {
    const { service } = setup({ note: 'Promoted from v2' });
    const d = await service.forOwner('w', A, 30);
    expect(d.currentConfig).toMatchObject({ version: 3, note: 'Promoted from v2' });
    expect(d.confirmedCases).toBe(1);
  });

  it('window: days filters the runs table and trend but not the latest run', async () => {
    const { service, add } = setup();
    add({ daysAgo: 40 });
    const d = await service.forOwner('w', A, 7);
    expect(d.runs).toHaveLength(0);
    expect(d.trend).toHaveLength(0);
    expect(d.latest!.id).toBe('r1');
  });
});

describe('EvalDashboardService.workspace', () => {
  it('AC-42/AC-80: cards only for agents and skills with cases', async () => {
    const { service, add } = setup();
    add({ daysAgo: 1 });
    add({ daysAgo: 0, scope: 'single_case', caseId: 'c1' });
    const w = await service.workspace('w');
    expect(w.agents.map((a) => a.ownerId)).toEqual(['a1']); // a2 exists but has no eval cases
    expect(w.skills.map((s) => s.ownerId)).toEqual(['sk1']);
    const card = w.agents[0]!;
    expect(card.lastRun!.scope).toBe('single_case');
    expect(card.lastCompleted!.id).toBe('r1'); // AC-52: single-case never becomes the headline run
    expect(w.recentRuns.length).toBeGreaterThan(0);
  });
});
