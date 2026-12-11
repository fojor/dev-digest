import { describe, it, expect } from 'vitest';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import { RunExecutor } from '../src/modules/eval/application/run-executor.js';
import { buildAgentConfig, buildSkillConfig } from '../src/modules/eval/application/owner-config.js';
import type {
  EvalEngine,
  EvalEngineInput,
  EvalEngineOutput,
} from '../src/modules/eval/domain/ports.js';
import type { EvalRun, FrozenCase, OwnerRef, RunConfig } from '../src/modules/eval/domain/types.js';
import { FakeRunsRepo, agentSource, clock, evalCase, hasher } from './helpers/eval-fakes.js';

const finding = { file: 'src/a.ts', startLine: 2, endLine: 2, title: 't', severity: 'WARNING', category: 'bug', rationale: 'r' };
const okOutput = (findings = [finding]): EvalEngineOutput => ({
  findings,
  dropped: [],
  tokensIn: 10,
  tokensOut: 5,
  costUsd: 0.01,
});

const agentCfg = (): RunConfig =>
  buildAgentConfig(agentSource('a1', { skills: [{ id: 's1', name: 'Sk', version: 1, body: 'rule body' }] }), hasher);
const skillCfg = (): RunConfig =>
  buildSkillConfig({ id: 'sk1', name: 'Sk', version: 2, body: 'skill body' }, agentSource('a1'), hasher);

async function setup(opts: {
  kind?: 'agent' | 'skill';
  n?: number;
  engine: (input: EvalEngineInput, call: number) => Promise<EvalEngineOutput>;
  resolve?: () => Promise<never | object>;
  timeoutMs?: number;
}) {
  const kind = opts.kind ?? 'agent';
  const owner: OwnerRef = kind === 'agent' ? { kind, id: 'a1' } : { kind, id: 'sk1' };
  const runs = new FakeRunsRepo();
  const cases = Array.from({ length: opts.n ?? 3 }, (_, i) => evalCase(`c${i + 1}`, owner));
  const frozen: FrozenCase[] = cases.map((c, position) => ({
    caseId: c.id,
    caseName: c.name,
    position,
    input: c.input,
    expectations: c.expectations,
    fingerprint: `fp${position}`,
  }));
  const created = await runs.createFrozenRun(
    {
      workspaceId: 'w',
      owner,
      scope: 'full',
      caseId: null,
      datasetVersion: 'ds-aaaaaa',
      config: kind === 'agent' ? agentCfg() : skillCfg(),
      configVersion: 1,
    },
    frozen,
  );
  if ('conflict' in created) throw new Error('unexpected');
  const run: EvalRun = created.run;
  const inputs: EvalEngineInput[] = [];
  const log = { info: [] as string[], error: [] as string[] };
  let call = 0;
  const engine: EvalEngine = {
    review: (input) => {
      inputs.push(input);
      return opts.engine(input, ++call);
    },
  };
  const executor = new RunExecutor({
    runs,
    engine,
    llm: { resolve: opts.resolve ?? (async () => ({ complete: () => Promise.reject(new Error('LLM called by scorer')) })) } as never,
    parseDiff: parseUnifiedDiff,
    renderSkill: (s) => `### Skill: ${s.name}\n\n${s.body}`,
    clock: clock(),
    log: { info: (m) => log.info.push(m), error: (m) => log.error.push(m) },
    timeoutMs: opts.timeoutMs,
  });
  return { executor, run, runs, inputs, log };
}

describe('RunExecutor', () => {
  it('AC-18/AC-33: engine sees only frozen values; results are persisted', async () => {
    const { executor, run, runs, inputs } = await setup({ engine: async () => okOutput() });
    await executor.execute(run);
    const allowed = new Set(['systemPrompt', 'model', 'strategy', 'skills', 'diff', 'task', 'llm', 'sessionId']);
    for (const input of inputs) {
      expect(Object.keys(input).every((k) => allowed.has(k))).toBe(true);
      expect(input.sessionId).toMatch(/^eval:run1:c\d$/);
      expect(input.skills).toEqual(['### Skill: Sk\n\nrule body']);
    }
    const saved = runs.saved.get(run.id)!;
    expect(saved).toHaveLength(3);
    expect(saved[0]).toMatchObject({ status: 'passed', tokensIn: 10, tokensOut: 5, costUsd: 0.01 });
    expect(saved[0]!.findings[0]!.classification).toBe('tp');
    expect(runs.runs.get(run.id)).toMatchObject({ status: 'completed' });
    expect(runs.runs.get(run.id)!.metrics).toMatchObject({ recall: 1, casesPassed: 3, casesTotal: 3 });
  });

  it('AC-79: a skill run passes exactly one skill block with the host config', async () => {
    const { executor, run, inputs } = await setup({ kind: 'skill', n: 1, engine: async () => okOutput() });
    await executor.execute(run);
    expect(inputs[0]!.skills).toEqual(['### Skill: Sk\n\nskill body']);
    expect(inputs[0]!.systemPrompt).toBe('review carefully');
  });

  it('AC-22: an engine error and a timeout are errored cases; the rest still run', async () => {
    const { executor, run, runs } = await setup({
      n: 4,
      timeoutMs: 20,
      engine: (_i, call) => {
        if (call === 2) return Promise.reject(new Error('provider boom'));
        if (call === 3) return new Promise<EvalEngineOutput>(() => undefined);
        return Promise.resolve(okOutput());
      },
    });
    await executor.execute(run);
    const saved = runs.saved.get(run.id)!;
    expect(saved.map((r) => r.status)).toEqual(['passed', 'errored', 'errored', 'passed']);
    expect(saved[1]!.error).toBe('provider boom');
    expect(saved[2]!.error).toBe('timeout');
    const done = runs.runs.get(run.id)!;
    expect(done.status).toBe('completed');
    expect(done.metrics).toMatchObject({ casesErrored: 2, recall: 0.5 });
  });

  it('AC-21: every case errored -> failed', async () => {
    const { executor, run, runs } = await setup({ engine: () => Promise.reject(new Error('x')) });
    await executor.execute(run);
    expect(runs.runs.get(run.id)).toMatchObject({ status: 'failed' });
  });

  it('missing key -> failed with the message, no engine call', async () => {
    const { executor, run, runs, inputs } = await setup({
      engine: async () => okOutput(),
      resolve: () => Promise.reject(new Error('No API key for openrouter')),
    });
    await executor.execute(run);
    expect(inputs).toHaveLength(0);
    expect(runs.runs.get(run.id)).toMatchObject({ status: 'failed', error: 'No API key for openrouter' });
  });
});

describe.each(['agent', 'skill'] as const)('RunExecutor: owner deleted (%s run, AC-81 / A6)', (kind) => {
  it('(a) gone before start: no engine call, no writes, no throw', async () => {
    const { executor, run, runs, inputs, log } = await setup({ kind, engine: async () => okOutput() });
    runs.dropRun(run.id);
    await expect(executor.execute(run)).resolves.toBeUndefined();
    expect(inputs).toHaveLength(0);
    expect(runs.calls).toEqual(['markRunning']);
    expect(log.error).toEqual([]);
    expect(log.info).toContain('eval.run.gone');
  });

  it('(b) gone mid-run: the next case is never started, no complete / fail', async () => {
    const { executor, run, runs, inputs, log } = await setup({ kind, engine: async () => okOutput() });
    // The owner is deleted while case 2 runs: its result write reports 0 rows changed.
    let saves = 0;
    const original = runs.saveCaseResult.bind(runs);
    runs.saveCaseResult = async (...args) => {
      saves++;
      if (saves === 2) runs.dropRun(run.id);
      return original(...args);
    };
    await executor.execute(run);
    expect(inputs).toHaveLength(2);
    expect(runs.calls).not.toContain('complete');
    expect(runs.calls).not.toContain('fail');
    expect(runs.runs.has(run.id)).toBe(false);
    expect(log.error).toEqual([]);
  });

  it('(c) gone between the last case and complete: resolves quietly', async () => {
    const { executor, run, runs, log } = await setup({ kind, n: 1, engine: async () => okOutput() });
    runs.onWrite = (name, id) => {
      if (name === 'saveCaseResult') runs.dropRun(id);
    };
    await expect(executor.execute(run)).resolves.toBeUndefined();
    expect(runs.calls.at(-1)).toBe('complete'); // attempted, reported 0 rows, nothing recreated
    expect(runs.runs.has(run.id)).toBe(false);
    expect(log.error).toEqual([]);
  });
});
