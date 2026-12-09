import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { StructuredRequest, StructuredResult } from '@devdigest/shared';
import {
  EvalCase,
  EvalCaseDraft,
  EvalOwnerDashboard,
  EvalRun,
  EvalRunComparison,
  EvalRunDetail,
  EvalWorkspaceDashboard,
  PromoteResult,
} from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockLLMProvider, MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { DrizzleEvalCasesRepository } from '../src/modules/eval/infrastructure/eval-cases.repository.js';
import { DrizzleEvalRunsRepository } from '../src/modules/eval/infrastructure/eval-runs.repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const PATCH = '@@ -1,3 +1,4 @@\n a\n+b\n c\n d';
const MISSING = '00000000-0000-4000-8000-000000000000';
const REVIEW = {
  verdict: 'comment',
  summary: 's',
  score: 50,
  findings: [
    {
      id: 'f',
      severity: 'WARNING',
      category: 'bug',
      title: 'planted',
      file: 'src/a.ts',
      start_line: 2,
      end_line: 2,
      rationale: 'r',
      confidence: 0.9,
    },
  ],
};

/** Mock model with a gate: runs stay active until `open()`; `entered` resolves on the first call. */
class GatedLLM extends MockLLMProvider {
  private gate: Promise<void> | null = null;
  private openGate: (() => void) | null = null;
  private signal!: () => void;
  entered: Promise<void> = new Promise((r) => (this.signal = r));
  finished = 0;

  constructor() {
    super('openai', { structuredBySchema: { Review: REVIEW } });
  }
  close() {
    this.gate = new Promise((r) => (this.openGate = r));
    this.entered = new Promise((r) => (this.signal = r));
  }
  open() {
    this.openGate?.();
    this.gate = null;
  }
  override async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.signal();
    if (this.gate) await this.gate;
    const out = await super.completeStructured(req);
    this.finished++;
    return out;
  }
}

d('eval routes (Testcontainers pg, mock model)', () => {
  let pg: PgFixture;
  let ws: string;
  let agentId: string;
  let findingAccepted: string;
  let findingDismissed: string;
  let findingUndecided: string;
  let llm: GatedLLM;
  let app: Awaited<ReturnType<typeof makeApp>>;

  function makeApp(model: GatedLLM) {
    return buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider({}),
        llm: { openrouter: model },
        git: new MockGitClient({ diff: `diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n${PATCH}\n` }),
      },
    });
  }

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [w] = await pg.handle.db.select().from(t.workspaces);
    ws = w!.id;
    const [agent] = await pg.handle.db.select().from(t.agents).where(eq(t.agents.workspaceId, ws));
    agentId = agent!.id;

    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'acme', name: 'evalrepo', fullName: 'acme/evalrepo' })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId: ws,
        repoId: repo!.id,
        number: 77,
        title: 'Eval PR',
        author: 'a',
        branch: 'feat',
        base: 'main',
        headSha: 'b'.repeat(40),
        body: 'body',
      })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({ prId: pr!.id, path: 'src/a.ts', additions: 1, patch: PATCH });
    const [review] = await pg.handle.db
      .insert(t.reviews)
      .values({ workspaceId: ws, prId: pr!.id, agentId, kind: 'review' })
      .returning();
    const base = { reviewId: review!.id, file: 'src/a.ts', severity: 'WARNING', category: 'bug', rationale: 'r', confidence: 0.9 };
    const rows = await pg.handle.db
      .insert(t.findings)
      .values([
        { ...base, startLine: 2, endLine: 2, title: 'accepted one', acceptedAt: new Date() },
        { ...base, startLine: 3, endLine: 3, title: 'dismissed one', dismissedAt: new Date() },
        { ...base, startLine: 4, endLine: 4, title: 'undecided one' },
      ])
      .returning();
    findingAccepted = rows[0]!.id;
    findingDismissed = rows[1]!.id;
    findingUndecided = rows[2]!.id;

    llm = new GatedLLM();
    app = await makeApp(llm);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({ method, url, ...(payload !== undefined ? { payload: payload as object } : {}) });

  async function draftOf(findingId: string) {
    const res = await call('GET', `/findings/${findingId}/eval-case-draft`);
    expect(res.statusCode).toBe(200);
    return EvalCaseDraft.parse(res.json());
  }

  const bodyFrom = (draft: EvalCaseDraft, over: Record<string, unknown> = {}) => ({
    name: draft.name,
    status: draft.status,
    input: draft.input,
    expectations: draft.expectations,
    source_finding_id: draft.source_finding_id,
    owner_kind: draft.owner_kind,
    owner_id: draft.owner_id,
    ...over,
  });

  async function waitStatus(runId: string, status: string) {
    await vi.waitFor(
      async () => {
        const res = await call('GET', `/eval-runs/${runId}`);
        expect(EvalRunDetail.parse(res.json()).run.status).toBe(status);
      },
      { timeout: 10_000, interval: 25 },
    );
  }

  /** Lets an executor that was unblocked finish its (ignored) writes before a negative assertion. */
  async function flush() {
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  }

  let acceptedCaseId = '';
  let dismissedCaseId = '';
  let run1 = '';
  let run2 = '';

  it('AC-3: draft is read-only and pre-filled; undecided finding is not eligible', async () => {
    const draft = await draftOf(findingAccepted);
    expect(draft).toMatchObject({ status: 'confirmed', owner_kind: 'agent', owner_id: agentId });
    expect(draft.expectations[0]).toMatchObject({ kind: 'must_find', file: 'src/a.ts', start_line: 2 });
    expect(draft.input.files).toEqual(['src/a.ts']);
    expect((await call('GET', `/agents/${agentId}/eval-cases`)).json()).toEqual([]);

    const undecided = await call('GET', `/findings/${findingUndecided}/eval-case-draft`);
    expect(undecided.statusCode).toBe(409);
    expect(undecided.json().error.code).toBe('eval_finding_not_eligible');
  });

  it('AC-5/AC-8: create 201, duplicate 409 with case id, links resolve', async () => {
    const created = await call('POST', '/eval-cases', bodyFrom(await draftOf(findingAccepted)));
    expect(created.statusCode).toBe(201);
    acceptedCaseId = EvalCase.parse(created.json()).id;

    const dup = await call('POST', '/eval-cases', bodyFrom(await draftOf(findingAccepted)));
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error).toMatchObject({ code: 'eval_case_exists', details: { case_id: acceptedCaseId } });

    const links = await call('GET', `/eval-cases/links?finding_ids=${findingAccepted},${findingDismissed}`);
    expect(links.json()).toEqual([
      { finding_id: findingAccepted, case_id: acceptedCaseId, owner_kind: 'agent', owner_id: agentId },
    ]);
  });

  it('AC-11/AC-12/AC-13: invalid expectations are 422, the input is immutable', async () => {
    const draft = await draftOf(findingDismissed);
    const exp = draft.expectations[0]!;

    const reversed = await call('POST', '/eval-cases', bodyFrom(draft, { source_finding_id: null, expectations: [{ ...exp, start_line: 4, end_line: 2 }] }));
    expect(reversed.statusCode).toBe(422);

    const outside = await call('POST', '/eval-cases', bodyFrom(draft, { source_finding_id: null, expectations: [{ ...exp, start_line: 50, end_line: 51 }] }));
    expect(outside.statusCode).toBe(422);
    expect(outside.json().error.code).toBe('eval_invalid_expectations');

    const contradictory = await call('POST', '/eval-cases', bodyFrom(draft, { source_finding_id: null, expectations: [{ ...exp, kind: 'must_find' }, { ...exp, kind: 'must_not_flag' }] }));
    expect(contradictory.statusCode).toBe(422);
    expect(contradictory.json().error.code).toBe('eval_contradictory_expectations');

    const patched = await call('PATCH', `/eval-cases/${acceptedCaseId}`, { input: { diff: 'x', files: [], meta: {} } });
    expect(patched.statusCode).toBe(422);
  });

  it('AC-6/AC-7: a dismissed finding saves as draft, confirm makes it runnable', async () => {
    const created = await call('POST', '/eval-cases', bodyFrom(await draftOf(findingDismissed)));
    expect(created.statusCode).toBe(201);
    const c = EvalCase.parse(created.json());
    expect(c.status).toBe('draft');
    dismissedCaseId = c.id;
    const confirmed = await call('POST', `/eval-cases/${c.id}/confirm`);
    expect(confirmed.statusCode).toBe(200);
    expect(EvalCase.parse(confirmed.json()).status).toBe('confirmed');
  });

  it('AC-15/AC-20: start 202 queued, a second start is 409 with the active run id; the run completes', async () => {
    llm.close();
    const started = await call('POST', `/agents/${agentId}/eval-runs`);
    expect(started.statusCode).toBe(202);
    const run = EvalRun.parse(started.json());
    expect(run.status).toBe('queued');
    run1 = run.id;
    await llm.entered;

    const again = await call('POST', `/agents/${agentId}/eval-runs`);
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toMatchObject({ code: 'eval_run_active', details: { active_run_id: run1 } });

    llm.open();
    await waitStatus(run1, 'completed');
    const detail = EvalRunDetail.parse((await call('GET', `/eval-runs/${run1}`)).json());
    expect(detail.results).toHaveLength(2);
    expect(detail.run.metrics).toMatchObject({ cases_total: 2 });
    expect(detail.run.config.kind === 'agent' && detail.run.config.skills).toEqual([]);
    expect(JSON.stringify(detail)).not.toContain('"body":"');
  });

  it('AC-37: compare two completed runs', async () => {
    const started = await call('POST', `/agents/${agentId}/eval-runs`);
    expect(started.statusCode).toBe(202);
    run2 = EvalRun.parse(started.json()).id;
    await waitStatus(run2, 'completed');
    const cmp = await call('GET', `/eval-runs/compare?base=${run1}&head=${run2}`);
    expect(cmp.statusCode).toBe(200);
    expect(EvalRunComparison.parse(cmp.json())).toMatchObject({ same_dataset: true });
    const bad = await call('GET', `/eval-runs/compare?base=${run1}&head=${MISSING}`);
    expect(bad.statusCode).toBe(404);
  });

  it('AC-36/AC-42: dashboards read the completed runs', async () => {
    const owner = EvalOwnerDashboard.parse((await call('GET', `/agents/${agentId}/eval-dashboard?days=30`)).json());
    expect(owner.latest?.id).toBe(run2);
    expect(owner.confirmed_cases).toBe(2);
    expect(owner.runs.length).toBeGreaterThanOrEqual(2);
    const wsDash = EvalWorkspaceDashboard.parse((await call('GET', '/eval/dashboard')).json());
    expect(wsDash.agents.some((a) => a.owner_id === agentId)).toBe(true);
  });

  it('AC-70/AC-71: promote creates the next agent version, earlier versions are untouched', async () => {
    const before = await call('GET', `/agents/${agentId}/versions`);
    const versionsBefore = before.json().length;
    const edit = await call('PUT', `/agents/${agentId}`, { system_prompt: 'A different prompt for the agent.' });
    expect(edit.statusCode).toBe(200);
    const currentVersion = edit.json().version as number;

    const preview = await call('GET', `/eval-runs/${run1}/promote-preview`);
    expect(preview.statusCode).toBe(200);
    expect(preview.json().is_current).toBe(false);

    const promoted = await call('POST', `/eval-runs/${run1}/promote`);
    expect(promoted.statusCode).toBe(200);
    const result = PromoteResult.parse(promoted.json());
    expect(result).toMatchObject({ owner_kind: 'agent', owner_id: agentId, new_version: currentVersion + 1 });

    const after = (await call('GET', `/agents/${agentId}/versions`)).json() as { version: number; note: string | null }[];
    expect(after.length).toBe(versionsBefore + 2);
    expect(after[0]).toMatchObject({ version: currentVersion + 1, note: 'Promoted from v1' });
    expect((await call('GET', `/agents/${agentId}`)).json().system_prompt).not.toBe('A different prompt for the agent.');
    // eval data is untouched
    expect(EvalRunDetail.parse((await call('GET', `/eval-runs/${run1}`)).json()).results).toHaveLength(2);
  });

  it('AC-50: a single-case run is a separate, shorter run', async () => {
    const started = await call('POST', `/eval-cases/${dismissedCaseId}/runs`);
    expect(started.statusCode).toBe(202);
    const run = EvalRun.parse(started.json());
    expect(run).toMatchObject({ scope: 'single_case', case_id: dismissedCaseId });
    await waitStatus(run.id, 'completed');
    const list = (await call('GET', `/eval-cases/${dismissedCaseId}`)).json();
    expect(EvalCase.parse(list).last_result?.run_id).toBe(run.id);
  });

  it('AC-14: deleting a case keeps past run details', async () => {
    const del = await call('DELETE', `/eval-cases/${dismissedCaseId}`);
    expect(del.statusCode).toBe(204);
    expect((await call('GET', `/eval-cases/${dismissedCaseId}`)).statusCode).toBe(404);
    expect(EvalRunDetail.parse((await call('GET', `/eval-runs/${run1}`)).json()).results).toHaveLength(2);
  });

  it('AC-81: deleting a skill removes its cases and runs, an active run stops quietly', async () => {
    const [skill] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId: ws, name: 'eval-skill', description: 'd', type: 'custom', source: 'manual', body: 'Check things.' })
      .returning();
    await pg.handle.db.insert(t.agentSkills).values({ agentId, skillId: skill!.id, order: 0, enabled: true });
    const draft = await draftOf(findingAccepted);
    const created = await call('POST', '/eval-cases', bodyFrom(draft, { source_finding_id: null, owner_kind: 'skill', owner_id: skill!.id }));
    expect(created.statusCode).toBe(201);

    llm.close();
    const started = await call('POST', `/skills/${skill!.id}/eval-runs`);
    expect(started.statusCode).toBe(202);
    const runId = EvalRun.parse(started.json()).id;
    await llm.entered;

    expect((await call('DELETE', `/skills/${skill!.id}`)).statusCode).toBe(200);
    expect((await call('GET', `/eval-runs/${runId}`)).statusCode).toBe(404);
    expect((await call('GET', `/skills/${skill!.id}/eval-cases`)).statusCode).toBe(404);

    llm.open();
    await vi.waitFor(() => expect(llm.finished).toBeGreaterThan(0));
    await flush();
    expect((await call('GET', `/eval-runs/${runId}`)).statusCode).toBe(404);
    const rows = await pg.handle.db.select().from(t.evalRuns).where(eq(t.evalRuns.id, runId));
    expect(rows).toHaveLength(0);
  });

  it('A6: deleting an agent removes its cases and runs, an active run stops quietly', async () => {
    const created = await call('POST', '/agents', {
      name: 'doomed',
      provider: 'openrouter',
      model: 'm',
      system_prompt: 'Review the diff.',
    });
    const doomed = created.json().id as string;
    const draft = await draftOf(findingAccepted);
    expect((await call('POST', '/eval-cases', bodyFrom(draft, { source_finding_id: null, owner_id: doomed }))).statusCode).toBe(201);

    llm.close();
    const started = await call('POST', `/agents/${doomed}/eval-runs`);
    expect(started.statusCode).toBe(202);
    const runId = EvalRun.parse(started.json()).id;
    await llm.entered;
    const finishedBefore = llm.finished;

    expect((await call('DELETE', `/agents/${doomed}`)).statusCode).toBe(200);
    expect((await call('GET', `/eval-runs/${runId}`)).statusCode).toBe(404);
    expect((await call('GET', `/agents/${doomed}/eval-cases`)).statusCode).toBe(404);

    llm.open();
    await vi.waitFor(() => expect(llm.finished).toBeGreaterThan(finishedBefore));
    await flush();
    const rows = await pg.handle.db.select().from(t.evalRuns).where(eq(t.evalRuns.id, runId));
    expect(rows).toHaveLength(0);
  });

  it('AC-19: no confirmed cases is 409 and creates no run', async () => {
    const created = await call('POST', '/agents', {
      name: 'empty',
      provider: 'openrouter',
      model: 'm',
      system_prompt: 'Review the diff.',
    });
    const emptyId = created.json().id as string;
    const res = await call('POST', `/agents/${emptyId}/eval-runs`);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('eval_no_confirmed_cases');
    expect(await call('GET', `/agents/${emptyId}/eval-runs`)).toMatchObject({ statusCode: 200 });
    expect((await call('GET', `/agents/${emptyId}/eval-runs`)).json()).toEqual([]);
  });

  it('other workspaces and unknown ids are 404', async () => {
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other-ws' }).returning();
    const [foreign] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId: other!.id, name: 'foreign', description: 'd', provider: 'openrouter', model: 'm', systemPrompt: 'p', version: 1 })
      .returning();
    expect((await call('GET', `/agents/${foreign!.id}/eval-cases`)).statusCode).toBe(404);
    expect((await call('POST', `/agents/${foreign!.id}/eval-runs`)).statusCode).toBe(404);
    expect((await call('GET', `/eval-runs/${MISSING}`)).statusCode).toBe(404);
    expect((await call('GET', `/eval-cases/${MISSING}`)).statusCode).toBe(404);
    expect((await call('GET', `/findings/${MISSING}/eval-case-draft`)).statusCode).toBe(404);
  });

  it('AC-23: a new process marks runs left running as failed / interrupted', async () => {
    const cases = new DrizzleEvalCasesRepository(pg.handle.db);
    const runs = new DrizzleEvalRunsRepository(pg.handle.db);
    const owner = { kind: 'agent' as const, id: agentId };
    const [c] = await cases.listByOwner(ws, owner);
    const created = await runs.createFrozenRun(
      {
        workspaceId: ws,
        owner,
        scope: 'single_case',
        caseId: c!.id,
        datasetVersion: 'ds-000000',
        config: {
          kind: 'agent',
          agentVersion: 1,
          fingerprint: 'fp',
          provider: 'openrouter',
          model: 'm',
          strategy: 'auto',
          systemPrompt: 'p',
          skills: [],
        },
        configVersion: 1,
      },
      [{ caseId: c!.id, caseName: c!.name, position: 0, input: c!.input, expectations: c!.expectations, fingerprint: 'x' }],
    );
    if (!('run' in created)) throw new Error('no run');
    expect(await runs.markRunning(created.run.id)).toBe(true);

    await makeApp(new GatedLLM()); // boot reaper runs while building the app
    const after = await runs.getById(ws, created.run.id);
    expect(after).toMatchObject({ status: 'failed', error: 'interrupted' });
  });
});
