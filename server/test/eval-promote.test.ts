import { describe, it, expect } from 'vitest';
import { EvalPromoteService } from '../src/modules/eval/application/eval-promote.service.js';
import { buildAgentConfig, buildSkillConfig } from '../src/modules/eval/application/owner-config.js';
import type { PromoteInput } from '../src/modules/eval/domain/ports.js';
import type { EvalRun, OwnerRef, RunConfig } from '../src/modules/eval/domain/types.js';
import { FakeRunsRepo, agentSource, agentsReader, hasher, skillsReader } from './helpers/eval-fakes.js';

const sk = (id: string, version = 1) => ({ id, name: id.toUpperCase(), version, body: `body ${id} v${version}` });

function setup(opts: { current?: ReturnType<typeof agentSource>; skills?: ReturnType<typeof sk>[] } = {}) {
  const frozenAgent = agentSource('a1', {
    version: 4,
    model: 'old-model',
    skills: [sk('s1', 1), sk('s2', 1), sk('s3', 1)],
  });
  const current = opts.current ?? agentSource('a1', { version: 6, model: 'new-model', skills: [sk('s1', 1)] });
  const runs = new FakeRunsRepo();
  const addRun = (config: RunConfig, owner: OwnerRef, over: Partial<EvalRun> = {}) => {
    const run: EvalRun = {
      id: `run${runs.runs.size + 1}`,
      workspaceId: 'w',
      owner,
      scope: 'full',
      caseId: null,
      status: 'completed',
      startedAt: new Date(0),
      durationMs: 1,
      progress: { done: 1, total: 1 },
      datasetVersion: 'ds-aaaaaa',
      caseCount: 1,
      config,
      metrics: null,
      costUsd: null,
      costPartial: false,
      trials: 1,
      ...over,
    };
    runs.runs.set(run.id, run);
    return run;
  };
  const promoted: { agentId: string; target: PromoteInput; note: string }[] = [];
  const restored: { skillId: string; version: number }[] = [];
  const service = new EvalPromoteService({
    runs,
    agents: agentsReader([current]),
    skills: skillsReader(opts.skills ?? [sk('s1', 1), sk('s2', 3)]), // s3 deleted, s2 moved on
    promoter: {
      promote: async (_ws, agentId, target, note) => {
        promoted.push({ agentId, target, note });
        return { newVersion: 7 };
      },
    },
    restorer: {
      restoreVersion: async (_ws, skillId, version) => {
        restored.push({ skillId, version });
        return { newVersion: 9 };
      },
    },
    hasher,
  });
  return { service, runs, addRun, promoted, restored, frozenAgent, current };
}

describe('EvalPromoteService', () => {
  it('AC-70: promotes the frozen config with the note "Promoted from v4"', async () => {
    const { service, addRun, promoted, frozenAgent } = setup();
    const run = addRun(buildAgentConfig(frozenAgent, hasher), { kind: 'agent', id: 'a1' });
    const out = await service.promote('w', run.id);
    expect(out).toMatchObject({
      kind: 'agent',
      runId: run.id,
      ownerId: 'a1',
      newVersion: 7,
      note: 'Promoted from v4',
    });
    expect(promoted[0]).toMatchObject({
      agentId: 'a1',
      note: 'Promoted from v4',
      target: { model: 'old-model', systemPrompt: 'review carefully', provider: 'openrouter', strategy: 'auto' },
    });
  });

  it('AC-72: a deleted skill is omitted, a changed skill is listed as not rolled back', async () => {
    const { service, addRun, promoted, frozenAgent } = setup();
    const run = addRun(buildAgentConfig(frozenAgent, hasher), { kind: 'agent', id: 'a1' });
    const preview = await service.preview('w', run.id);
    expect(preview.omittedSkills.map((s) => s.id)).toEqual(['s3']);
    expect(preview.skillsNotRolledBack).toEqual([
      { id: 's2', name: 'S2', frozenVersion: 1, currentVersion: 3 },
    ]);
    await service.promote('w', run.id);
    expect(promoted[0]!.target.skillIds).toEqual(['s1', 's2']); // run order, deleted one dropped
  });

  it('AC-69: a run equal to the current config is not promotable', async () => {
    const { service, addRun, current, promoted } = setup();
    const run = addRun(buildAgentConfig(current, hasher), { kind: 'agent', id: 'a1' });
    expect((await service.preview('w', run.id)).isCurrent).toBe(true);
    await expect(service.promote('w', run.id)).rejects.toMatchObject({ code: 'eval_promote_not_allowed' });
    expect(promoted).toHaveLength(0);
  });

  it('AC-69: single-case and unfinished runs are not promotable', async () => {
    const { service, addRun, frozenAgent } = setup();
    const cfg = buildAgentConfig(frozenAgent, hasher);
    const single = addRun(cfg, { kind: 'agent', id: 'a1' }, { scope: 'single_case', caseId: 'c1' });
    const failed = addRun(cfg, { kind: 'agent', id: 'a1' }, { status: 'failed' });
    for (const r of [single, failed]) {
      await expect(service.promote('w', r.id)).rejects.toMatchObject({ code: 'eval_promote_not_allowed' });
    }
  });

  it('AC-74: a skill run restores the run\'s skill version and leaves the host agent alone', async () => {
    const { service, addRun, restored, promoted } = setup({ skills: [sk('sk1', 5)] });
    const host = agentSource('a1');
    const cfg = buildSkillConfig(sk('sk1', 2), host, hasher);
    const run = addRun(cfg, { kind: 'skill', id: 'sk1' });
    const out = await service.promote('w', run.id);
    expect(restored).toEqual([{ skillId: 'sk1', version: 2 }]);
    expect(out).toMatchObject({
      kind: 'skill',
      runId: run.id,
      ownerId: 'sk1',
      newVersion: 9,
      note: 'Restored from v2',
    });
    expect(promoted).toHaveLength(0);
  });

  it('AC-74: the current skill version is not promotable', async () => {
    const { service, addRun } = setup({ skills: [sk('sk1', 2)] });
    const run = addRun(buildSkillConfig(sk('sk1', 2), agentSource('a1'), hasher), { kind: 'skill', id: 'sk1' });
    await expect(service.promote('w', run.id)).rejects.toMatchObject({ code: 'eval_promote_not_allowed' });
  });

  it('AC-71: promote never writes eval runs or cases', async () => {
    const { service, addRun, runs, frozenAgent } = setup();
    const run = addRun(buildAgentConfig(frozenAgent, hasher), { kind: 'agent', id: 'a1' });
    await service.promote('w', run.id);
    expect(runs.calls).toEqual([]);
    expect(runs.createCalls).toBe(0);
  });
});
