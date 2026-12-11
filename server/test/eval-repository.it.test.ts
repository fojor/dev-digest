import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { DrizzleEvalCasesRepository } from '../src/modules/eval/infrastructure/eval-cases.repository.js';
import { DrizzleEvalRunsRepository } from '../src/modules/eval/infrastructure/eval-runs.repository.js';
import { DrizzleAgentsRepository } from '../src/modules/agents/infrastructure/agents.repository.js';
import { DrizzleSkillsRepository } from '../src/modules/skills/infrastructure/skills.repository.js';
import type { CaseResult, EvalCase, FrozenCase, OwnerRef, RunConfig, RunMetrics } from '../src/modules/eval/domain/types.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const DIFF = `diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,3 +1,4 @@\n a\n+b\n c\n d\n`;
const INPUT = {
  diff: DIFF,
  files: ['src/a.ts'],
  meta: { repo: 'o/n', prNumber: 1, title: 'PR', base: 'main', headSha: 'abc' },
};
const EXPECTATIONS = [{ kind: 'must_find' as const, file: 'src/a.ts', startLine: 2, endLine: 2 }];
const METRICS: RunMetrics = {
  recall: 1,
  precision: 1,
  groundingPassRate: 1,
  invalidCitations: 0,
  casesPassed: 1,
  casesTotal: 1,
  casesErrored: 0,
  tp: 1,
  fpMustNotFlag: 0,
  fpUnlabelled: 0,
  duplicates: 0,
};

const agentConfig = (v = 1): RunConfig => ({
  kind: 'agent',
  agentVersion: v,
  fingerprint: `fp-${v}`,
  provider: 'openrouter',
  model: 'm',
  strategy: 'auto',
  systemPrompt: 'review',
  skills: [],
});

const skillConfig = (skillId: string, hostId: string): RunConfig => ({
  kind: 'skill',
  skillId,
  skillVersion: 1,
  skillBody: 'body',
  fingerprint: 'sfp',
  hostAgent: { id: hostId, name: 'h', version: 1, provider: 'openrouter', model: 'm', strategy: 'auto', systemPrompt: 'p' },
});

const result = (position: number, over: Partial<CaseResult> = {}): CaseResult => ({
  caseId: null,
  caseName: `case-${position}`,
  position,
  status: 'passed',
  expectations: EXPECTATIONS.map((e) => ({ ...e, matchedFindingIndex: 0 })),
  findings: [
    { file: 'src/a.ts', startLine: 2, endLine: 2, title: 't', severity: 'WARNING', category: 'bug', rationale: 'r', classification: 'tp' },
  ],
  dropped: [],
  durationMs: 5,
  tokensIn: 1,
  tokensOut: 1,
  costUsd: 0.01,
  ...over,
});

d('eval repositories (Testcontainers pg)', () => {
  let pg: PgFixture;
  let ws: string;
  let cases: DrizzleEvalCasesRepository;
  let runs: DrizzleEvalRunsRepository;
  let agentA: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [w] = await pg.handle.db.select().from(t.workspaces);
    ws = w!.id;
    cases = new DrizzleEvalCasesRepository(pg.handle.db);
    runs = new DrizzleEvalRunsRepository(pg.handle.db);
    const [a] = await pg.handle.db.select().from(t.agents).where(eq(t.agents.workspaceId, ws));
    agentA = a!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function newAgent(): Promise<string> {
    const agents = new DrizzleAgentsRepository(pg.handle.db);
    const a = await agents.create(
      { workspaceId: ws, name: `ag-${Math.random().toString(36).slice(2, 8)}`, provider: 'openrouter', model: 'm', systemPrompt: 'p' },
      1,
    );
    return a.id;
  }

  async function newSkill(): Promise<string> {
    const skills = new DrizzleSkillsRepository(pg.handle.db);
    const s = await skills.create(
      {
        workspaceId: ws,
        name: `sk-${Math.random().toString(36).slice(2, 8)}`,
        description: 'd',
        type: 'custom',
        source: 'manual',
        body: 'body',
      },
      1,
    );
    return s.id;
  }

  async function newCase(owner: OwnerRef, extra: { sourceFindingId?: string } = {}): Promise<EvalCase> {
    const res = await cases.create({
      workspaceId: ws,
      owner,
      name: `c-${Math.random().toString(36).slice(2, 8)}`,
      status: 'confirmed',
      input: INPUT,
      expectations: EXPECTATIONS,
      ...extra,
    });
    if ('conflict' in res) throw new Error('unexpected conflict');
    return res.case;
  }

  const frozen = (c: EvalCase, position = 0): FrozenCase => ({
    caseId: c.id,
    caseName: c.name,
    position,
    input: INPUT,
    expectations: EXPECTATIONS,
    fingerprint: `fp-${c.id}`,
  });

  async function startRun(owner: OwnerRef, scope: 'full' | 'single_case', cs: EvalCase[], config?: RunConfig) {
    return runs.createFrozenRun(
      {
        workspaceId: ws,
        owner,
        scope,
        caseId: scope === 'single_case' ? cs[0]!.id : null,
        datasetVersion: 'ds-aaaaaa',
        config: config ?? agentConfig(),
        configVersion: 1,
      },
      cs.map((c, i) => frozen(c, i)),
    );
  }

  it('AC-20/AC-55: partial unique indexes allow one active full run per owner and one single-case run per case', async () => {
    const owner = { kind: 'agent' as const, id: await newAgent() };
    const c1 = await newCase(owner);
    const c2 = await newCase(owner);

    const full = await startRun(owner, 'full', [c1, c2]);
    expect('run' in full).toBe(true);
    const second = await startRun(owner, 'full', [c1, c2]);
    expect(second).toEqual({ conflict: 'run' in full ? full.run.id : '' });
    expect(await runs.activeFullRunId(owner)).toBe('run' in full ? full.run.id : '');

    // a single-case run beside the active full run is allowed (AC-54)
    const s1 = await startRun(owner, 'single_case', [c1]);
    expect('run' in s1).toBe(true);
    // same case twice conflicts, a different case does not
    const s1b = await startRun(owner, 'single_case', [c1]);
    expect(s1b).toEqual({ conflict: 'run' in s1 ? s1.run.id : '' });
    const s2 = await startRun(owner, 'single_case', [c2]);
    expect('run' in s2).toBe(true);
  });

  it('AC-8: one case per source finding', async () => {
    const [f] = await pg.handle.db.select().from(t.findings).limit(1);
    expect(f).toBeDefined();
    const owner = { kind: 'agent' as const, id: agentA };
    const first = await newCase(owner, { sourceFindingId: f!.id });
    const dup = await cases.create({
      workspaceId: ws,
      owner,
      name: 'dup',
      status: 'draft',
      input: INPUT,
      expectations: EXPECTATIONS,
      sourceFindingId: f!.id,
    });
    expect(dup).toEqual({ conflict: first.id });
    expect(await cases.linksForFindings(ws, [f!.id])).toEqual([{ findingId: f!.id, caseId: first.id, owner }]);
  });

  it('AC-14: deleting a case keeps the run results (case_id is not a constraint on them)', async () => {
    const owner = { kind: 'agent' as const, id: await newAgent() };
    const c = await newCase(owner);
    const started = await startRun(owner, 'single_case', [c]);
    if (!('run' in started)) throw new Error('no run');
    expect(await cases.delete(ws, c.id)).toBe(true);
    const detail = await runs.results(started.run.id);
    expect(detail).toHaveLength(1);
    expect(detail[0]!.caseName).toBe(c.name);
    expect((await runs.getById(ws, started.run.id))?.caseId).toBeNull();
    expect((await runs.frozenCases(started.run.id))[0]!.input.diff).toBe(DIFF);
  });

  it('AC-9: last_result picks the latest completed run of any scope', async () => {
    const owner = { kind: 'agent' as const, id: await newAgent() };
    const c = await newCase(owner);
    const first = await startRun(owner, 'full', [c]);
    if (!('run' in first)) throw new Error('no run');
    expect(await runs.markRunning(first.run.id)).toBe(true);
    expect(await runs.saveCaseResult(first.run.id, result(0, { status: 'failed', findings: [] }), 1)).toBe(true);
    expect(await runs.complete(first.run.id, 'completed', METRICS, { costUsd: 0.01, partial: false })).toBe(true);
    // not completed yet: ignored
    const second = await startRun(owner, 'single_case', [c]);
    if (!('run' in second)) throw new Error('no run');
    expect((await cases.lastResults([c.id])).get(c.id)?.runId).toBe(first.run.id);
    expect(await runs.markRunning(second.run.id)).toBe(true);
    expect(await runs.saveCaseResult(second.run.id, result(0), 1)).toBe(true);
    expect(await runs.complete(second.run.id, 'completed', METRICS, { costUsd: 0.02, partial: false })).toBe(true);
    const last = (await cases.lastResults([c.id])).get(c.id);
    expect(last).toMatchObject({ runId: second.run.id, status: 'passed', expectedCount: 1, gotCount: 1 });
    const persisted = await runs.getById(ws, second.run.id);
    expect(persisted).toMatchObject({ status: 'completed', scope: 'single_case', progress: { done: 1, total: 1 } });
    expect(persisted?.metrics?.recall).toBe(1);
  });

  async function expectWritesReturnFalse(runId: string) {
    expect(await runs.getById(ws, runId)).toBeUndefined();
    expect(await runs.markRunning(runId)).toBe(false);
    expect(await runs.saveCaseResult(runId, result(0), 1)).toBe(false);
    expect(await runs.complete(runId, 'completed', METRICS, { costUsd: null, partial: false })).toBe(false);
    expect(await runs.fail(runId, 'x')).toBe(false);
    const rows = await pg.handle.db.select().from(t.evalRuns).where(eq(t.evalRuns.id, runId));
    expect(rows).toHaveLength(0);
  }

  it('AC-81: deleting a skill removes its cases, runs (incl. a running one) and results', async () => {
    const skillId = await newSkill();
    const owner = { kind: 'skill' as const, id: skillId };
    const c = await newCase(owner);
    const started = await startRun(owner, 'full', [c], skillConfig(skillId, agentA));
    if (!('run' in started)) throw new Error('no run');
    expect(await runs.markRunning(started.run.id)).toBe(true);

    const skills = new DrizzleSkillsRepository(pg.handle.db);
    expect(await skills.delete(ws, skillId)).toBe(true);

    expect(await cases.listByOwner(ws, owner)).toEqual([]);
    expect(await runs.results(started.run.id)).toEqual([]);
    await expectWritesReturnFalse(started.run.id);
  });

  it('A6: deleting an agent removes its cases and runs but not skill runs it hosted', async () => {
    const agentId = await newAgent();
    const owner = { kind: 'agent' as const, id: agentId };
    const c = await newCase(owner);
    const started = await startRun(owner, 'full', [c]);
    if (!('run' in started)) throw new Error('no run');
    expect(await runs.markRunning(started.run.id)).toBe(true);

    const skillId = await newSkill();
    const skillOwner = { kind: 'skill' as const, id: skillId };
    const sc = await newCase(skillOwner);
    const hosted = await startRun(skillOwner, 'full', [sc], skillConfig(skillId, agentId));
    if (!('run' in hosted)) throw new Error('no run');

    const agents = new DrizzleAgentsRepository(pg.handle.db);
    expect(await agents.delete(ws, agentId)).toBe(true);

    expect(await cases.listByOwner(ws, owner)).toEqual([]);
    await expectWritesReturnFalse(started.run.id);
    expect(await runs.getById(ws, hosted.run.id)).toBeDefined();
  });

  it('AC-23: the reaper fails queued and running runs as interrupted', async () => {
    const owner = { kind: 'agent' as const, id: await newAgent() };
    const c = await newCase(owner);
    const started = await startRun(owner, 'full', [c]);
    if (!('run' in started)) throw new Error('no run');
    expect(await runs.markRunning(started.run.id)).toBe(true);
    expect(await runs.reapInterrupted()).toBeGreaterThanOrEqual(1);
    const after = await runs.getById(ws, started.run.id);
    expect(after).toMatchObject({ status: 'failed', error: 'interrupted' });
    expect(await runs.activeFullRunId(owner)).toBeUndefined();
  });

  it('lists runs with owner names and never selects the frozen input', async () => {
    const owner = { kind: 'agent' as const, id: await newAgent() };
    const c = await newCase(owner);
    const started = await startRun(owner, 'single_case', [c]);
    if (!('run' in started)) throw new Error('no run');
    const list = await runs.listByOwner(ws, owner);
    expect(list).toHaveLength(1);
    expect(list[0]!.ownerName).toMatch(/^ag-/);
    expect(list[0]!.caseName).toBe(c.name);
    expect(JSON.stringify(list[0])).not.toContain('diff --git');
  });
});
