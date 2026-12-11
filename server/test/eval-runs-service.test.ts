import { describe, it, expect } from 'vitest';
import { EvalRunsService } from '../src/modules/eval/application/eval-runs.service.js';
import type { EvalRun } from '../src/modules/eval/domain/types.js';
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

function setup(
  opts: {
    cases?: ReturnType<typeof evalCase>[];
    agents?: ReturnType<typeof agentSource>[];
    settings?: Record<string, string | null>;
  } = {},
) {
  const clk = clock();
  const runs = new FakeRunsRepo(clk);
  const agents = agentsReader(
    opts.agents ?? [
      agentSource('a1', { skills: [{ id: 'sk1', name: 'S', version: 2, body: 'rule' }] }),
      agentSource('a0', { name: 'Zed', skills: [{ id: 'sk1', name: 'S', version: 2, body: 'rule' }] }),
    ],
  );
  const cases = casesRepo(opts.cases ?? [evalCase('c1', A), evalCase('c2', A), evalCase('c3', A, { status: 'draft' })]);
  const started: EvalRun[] = [];
  const logged: unknown[] = [];
  const service = new EvalRunsService({
    runs,
    cases,
    agents,
    skills: skillsReader([{ id: 'sk1', name: 'S', version: 2, body: 'rule' }]),
    skillSettings: skillSettings(opts.settings),
    hasher,
    executor: {
      execute: (run) => {
        started.push(run);
        return new Promise<void>(() => undefined); // never finishes: the start call must not wait
      },
    },
    clock: clk,
    logError: (e) => logged.push(e),
  });
  return { service, runs, cases, started, logged, agents };
}

describe('EvalRunsService.startFull', () => {
  it('AC-15/AC-16: returns the queued run before the executor resolves, with frozen data', async () => {
    const { service, runs, started } = setup();
    const run = await service.startFull('w', A);
    expect(run.status).toBe('queued');
    expect(started).toHaveLength(1);
    const frozen = await runs.frozenCases(run.id);
    expect(frozen).toHaveLength(2);
    expect(run.datasetVersion).toMatch(/^ds-[0-9a-f]{6}$/);
    expect(run.config.kind).toBe('agent');
    expect(run.config.fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  it('AC-6: draft cases are excluded from a full run', async () => {
    const { service, runs } = setup();
    const run = await service.startFull('w', A);
    expect((await runs.frozenCases(run.id)).map((c) => c.caseId)).toEqual(['c1', 'c2']);
  });

  it('AC-17: editing a case or the agent after start does not change the frozen run', async () => {
    const { service, runs, cases, agents } = setup();
    const run = await service.startFull('w', A);
    cases.items[0]!.input.diff = 'changed';
    cases.items[0]!.expectations.push({ kind: 'must_not_flag', file: 'x', startLine: 1, endLine: 1 });
    agents.list[0]!.systemPrompt = 'different';
    const frozen = await runs.frozenCases(run.id);
    expect(frozen[0]!.input.diff).not.toBe('changed');
    expect(frozen[0]!.expectations).toHaveLength(1);
    expect(run.config.kind === 'agent' && run.config.systemPrompt).toBe('review carefully');
  });

  it('AC-19: zero confirmed cases -> EvalNoConfirmedCases and nothing is created', async () => {
    const { service, runs } = setup({ cases: [evalCase('c1', A, { status: 'draft' })] });
    await expect(service.startFull('w', A)).rejects.toMatchObject({ code: 'eval_no_confirmed_cases' });
    expect(runs.createCalls).toBe(0);
  });

  it('AC-20: a second full run is refused with the active run id', async () => {
    const { service } = setup();
    const first = await service.startFull('w', A);
    await expect(service.startFull('w', A)).rejects.toMatchObject({
      code: 'eval_run_active',
      details: { active_run_id: first.id },
    });
  });

  it('AC-77/AC-78/AC-79: skill run uses the default host (first by name) and refuses without one', async () => {
    const { service } = setup({ cases: [evalCase('k1', S)] });
    const run = await service.startFull('w', S);
    expect(run.config.kind === 'skill' && run.config.hostAgent.id).toBe('a1');
    expect(run.config.kind === 'skill' && run.config.skillBody).toBe('rule');

    const none = setup({
      cases: [evalCase('k1', S)],
      agents: [agentSource('a1')],
    });
    await expect(none.service.startFull('w', S)).rejects.toMatchObject({ code: 'eval_no_host_agent' });
    expect(none.runs.createCalls).toBe(0);
  });

  it('AC-77: a stored host choice wins over the default', async () => {
    const { service } = setup({ cases: [evalCase('k1', S)], settings: { sk1: 'a0' } });
    const run = await service.startFull('w', S);
    expect(run.config.kind === 'skill' && run.config.hostAgent.id).toBe('a0');
  });
});

describe('EvalRunsService.startSingleCase', () => {
  it('AC-54: a single-case run starts while a full run is active', async () => {
    const { service } = setup();
    const full = await service.startFull('w', A);
    const single = await service.startSingleCase('w', 'c1');
    expect(single.scope).toBe('single_case');
    expect(single.id).not.toBe(full.id);
  });

  it('AC-55: the same case twice conflicts, different cases both start', async () => {
    const { service } = setup();
    const first = await service.startSingleCase('w', 'c1');
    await expect(service.startSingleCase('w', 'c1')).rejects.toMatchObject({
      code: 'eval_run_active',
      details: { active_run_id: first.id },
    });
    await expect(service.startSingleCase('w', 'c2')).resolves.toMatchObject({ scope: 'single_case' });
  });
});

describe('EvalRunsService.runAllAgents', () => {
  it('AC-24/AC-80: started / skipped with reasons; never skill runs', async () => {
    const { service, runs, started } = setup({
      cases: [evalCase('c1', A), evalCase('k1', S)],
      agents: [
        agentSource('a1'),
        agentSource('a2', { enabled: false }),
        agentSource('a3'), // no cases
        agentSource('a4'),
      ],
    });
    await service.startFull('w', { kind: 'agent', id: 'a1' }).catch(() => undefined);
    const res = await service.runAllAgents('w');
    expect(res.skipped.find((s) => s.agentId === 'a1')?.reason).toBe('active_run');
    expect(res.skipped.find((s) => s.agentId === 'a2')?.reason).toBe('disabled');
    expect(res.skipped.find((s) => s.agentId === 'a3')?.reason).toBe('no_confirmed_cases');
    expect(res.started).toEqual([]);
    expect([...runs.runs.values()].every((r) => r.owner.kind === 'agent')).toBe(true);
    expect(started).toHaveLength(1);
  });

  it('AC-24: starts every runnable agent', async () => {
    const { service } = setup({
      cases: [evalCase('c1', A), evalCase('c9', { kind: 'agent', id: 'a9' })],
      agents: [agentSource('a1'), agentSource('a9')],
    });
    const res = await service.runAllAgents('w');
    expect(res.started.map((s) => s.agentId).sort()).toEqual(['a1', 'a9']);
  });
});

describe('EvalRunsService.reapInterrupted / detail', () => {
  it('AC-23: queued and running runs become failed with `interrupted`', async () => {
    const { service, runs } = setup();
    const run = await service.startFull('w', A);
    expect(await service.reapInterrupted()).toBe(1);
    expect(runs.runs.get(run.id)).toMatchObject({ status: 'failed', error: 'interrupted' });
  });

  it('unknown run -> eval_run_not_found', async () => {
    const { service } = setup();
    await expect(service.detail('w', 'nope')).rejects.toMatchObject({ code: 'eval_run_not_found' });
  });
});
