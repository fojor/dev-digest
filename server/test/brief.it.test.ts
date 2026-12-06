/**
 * PR Brief routes — real route, service and repository on Postgres; the model is a
 * controllable LLMProvider stub (hold / fail on demand). Wiring check for the
 * intent / blast / smart-diff ports built in the container.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { LLMProvider, StructuredRequest } from '@devdigest/shared';
import { PrBriefResponse } from '@devdigest/shared';
import { MockGitHubClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import { ExternalServiceError } from '../src/platform/errors.js';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const FIXTURE = {
  summary: 'Changes the thing. For a reason. Third. Fourth.',
  risks: [
    { kind: 'k', title: 'real', explanation: 'e', severity: 'high', file_refs: ['src/a.ts'] },
    { kind: 'k', title: 'ghost', explanation: 'e', severity: 'low', file_refs: ['src/ghost.ts'] },
  ],
  review_focus: [{ file: 'src/a.ts', line: 3, reason: 'Start here.' }],
};

class ControlledLLM {
  readonly id = 'openai' as const;
  requests: StructuredRequest<unknown>[] = [];
  mode: 'ok' | 'fail' = 'ok';
  private release: Promise<void> = Promise.resolve();
  private enteredResolve: () => void = () => undefined;
  entered: Promise<void> = new Promise((r) => (this.enteredResolve = r));
  hold(): () => void {
    let go!: () => void;
    this.release = new Promise<void>((r) => (go = r));
    this.entered = new Promise<void>((r) => (this.enteredResolve = r));
    return go;
  }
  async completeStructured(req: StructuredRequest<unknown>) {
    this.requests.push(req);
    this.enteredResolve();
    await this.release;
    if (this.mode === 'fail') throw new ExternalServiceError('OpenAI structured output failed schema validation');
    return { data: FIXTURE, model: req.model, tokensIn: 10, tokensOut: 5, costUsd: 0.01, raw: '', attempts: 1 };
  }
  async listModels() { return []; }
  async complete() { throw new Error('unused'); }
  async embed() { return []; }
}

d('brief routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function makeApp(opts: { llm?: boolean; secrets?: Record<string, string> } = {}) {
    const llm = new ControlledLLM();
    const repoIntel = {
      getIndexState: async () => ({ status: 'degraded', lastIndexedSha: '', degradedReason: 'no_data' }),
      getBlastRadius: async () => ({ changedSymbols: [], callers: [], impactedEndpoints: [], factsByFile: {}, degraded: true, maxCallersPerSymbol: 20 }),
    } as unknown as RepoIntel;
    const app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        repoIntel,
        github: new MockGitHubClient(),
        secrets: new MockSecretsProvider(opts.secrets ?? {}),
        ...(opts.llm === false ? {} : { llm: { openai: llm as unknown as LLMProvider } }),
      },
    });
    return { app, llm };
  }

  async function seedPr(patch = '@@ -1,2 +40,5 @@ x\n+a') {
    const name = `brief-${Math.random().toString(36).slice(2, 8)}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({ workspaceId, repoId: repo!.id, number: 1, title: 'Change thing', author: 'a', branch: 'f', base: 'main', headSha: 'deadbeef1' })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({ prId: pr!.id, path: 'src/a.ts', additions: 4, deletions: 1, patch });
    return pr!;
  }

  it('AC2/E20: no row and a legacy row → brief null, not auto-eligible', async () => {
    const { app } = await makeApp();
    const pr = await seedPr();
    let res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` });
    expect(res.statusCode).toBe(200);
    expect(PrBriefResponse.parse(res.json())).toMatchObject({ brief: null, auto_eligible: false });
    await pg.handle.db.insert(t.prBrief).values({ prId: pr.id, json: { intent: {}, blast: {}, risks: [], history: [] } });
    res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` });
    expect(res.json()).toMatchObject({ brief: null, auto_eligible: false });
    await app.close();
  });

  it('AC3/AC6/AC10/AC13/AC18/AC36: POST generates, GET reads without a model call', async () => {
    const { app, llm } = await makeApp();
    const pr = await seedPr();
    const res =await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief` }); // absent body (C8)
    expect(res.statusCode).toBe(200);
    const body = PrBriefResponse.parse(res.json());
    expect(body.brief?.provenance).toMatchObject({ head_sha: 'deadbeef1', trigger: 'user' });
    expect(body.brief?.summary).toBe('Changes the thing. For a reason. Third.');
    expect(body.brief?.risks.map((r) => r.title)).toEqual(['real']);
    expect(body.brief?.provenance.removed_items).toBeGreaterThanOrEqual(1);
    expect(body.brief?.review_focus).toEqual([{ file: 'src/a.ts', line: 40, reason: 'Start here.' }]);
    expect(llm.requests).toHaveLength(1);
    expect(llm.requests[0]!.model).toBe('gpt-4.1');
    const prompt = JSON.stringify(llm.requests[0]!.messages);
    expect(prompt).not.toContain('@@');
    expect(prompt).toContain('lines 40-44');
    const get = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` });
    expect(get.json().brief.summary).toBe(body.brief?.summary);
    expect(llm.requests).toHaveLength(1);
    await app.close();
  });

  it('AC20/AC33/NFR11: a failed auto-run is not repeated for the same head', async () => {
    const { app, llm } = await makeApp();
    const pr = await seedPr();
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief`, payload: { trigger: 'user' } });
    await pg.handle.db.update(t.pullRequests).set({ headSha: 'newhead22' }).where(eq(t.pullRequests.id, pr.id));
    let get = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` });
    expect(get.json().auto_eligible).toBe(true);
    llm.mode = 'fail';
    const post = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief`, payload: { trigger: 'auto' } });
    expect(post.statusCode).toBe(200);
    expect(post.json().last_failure).toMatchObject({ trigger: 'auto', reason: 'invalid_answer' });
    expect(post.json().brief.provenance.head_sha).toBe('deadbeef1');
    const before = llm.requests.length;
    get = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` });
    expect(get.json().auto_eligible).toBe(false);
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief`, payload: { trigger: 'auto' } });
    expect(llm.requests.length).toBe(before);
    await app.close();
  });

  it('AC31: two concurrent POSTs share one generation', async () => {
    const { app, llm } = await makeApp();
    const pr = await seedPr();
    const release = llm.hold();
    // generate() joins a running generation synchronously, so once the second call
    // has been made request b has provably joined; only then is the model released.
    const service = app.container.briefService;
    const original = service.generate.bind(service);
    let calls = 0;
    let secondCalled!: () => void;
    const secondCall = new Promise<void>((r) => (secondCalled = r));
    vi.spyOn(service, 'generate').mockImplementation((...args) => {
      const p = original(...args);
      if (++calls === 2) secondCalled();
      return p;
    });
    const a = app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief` });
    await llm.entered;
    const b = app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief` });
    await secondCall;
    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect(llm.requests).toHaveLength(1);
    expect(ra.json()).toEqual(rb.json());
    await app.close();
  });

  it('404 for an unknown PR', async () => {
    const { app } = await makeApp();
    const res = await app.inject({ method: 'GET', url: '/pulls/00000000-0000-4000-8000-000000000000/brief' });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it('AC1/E33: default Risk Brief model with an injected openai provider → model_key_configured true', async () => {
    const { app } = await makeApp();
    const pr = await seedPr();
    const res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` });
    expect(PrBriefResponse.parse(res.json()).model_key_configured).toBe(true);
    await app.close();
  });

  it('AC37/AC38/AC39/E34: no key hides and never writes; the key brings the same brief back', async () => {
    const keyed = await makeApp();
    const pr = await seedPr();
    const first = await keyed.app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief`, payload: { trigger: 'user' } });
    const stored = PrBriefResponse.parse(first.json()).brief;
    expect(stored).not.toBeNull();
    await pg.handle.db.update(t.pullRequests).set({ headSha: 'newhead33' }).where(eq(t.pullRequests.id, pr.id));
    const rowBefore = await pg.handle.db.select().from(t.prBrief).where(eq(t.prBrief.prId, pr.id));

    const bare = await makeApp({ llm: false, secrets: {} });
    const get = PrBriefResponse.parse((await bare.app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` })).json());
    expect(get).toMatchObject({ model_key_configured: false, auto_eligible: false });
    const post = await bare.app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief`, payload: { trigger: 'auto' } });
    expect(post.statusCode).toBe(200);
    expect(await pg.handle.db.select().from(t.prBrief).where(eq(t.prBrief.prId, pr.id))).toEqual(rowBefore);
    expect(bare.llm.requests).toHaveLength(0);

    const back = PrBriefResponse.parse((await keyed.app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` })).json());
    expect(back).toMatchObject({ model_key_configured: true, last_failure: null, auto_eligible: true });
    expect(back.brief).toEqual(stored);
    await bare.app.close();
    await keyed.app.close();
  });

  it('E31/NFR12: user POST without a key → no_api_key, brief unchanged, log line requests 0', async () => {
    const keyed = await makeApp();
    const pr = await seedPr();
    const first = await keyed.app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief`, payload: { trigger: 'user' } });
    const stored = PrBriefResponse.parse(first.json()).brief;
    const bare = await makeApp({ llm: false, secrets: {} });
    const info = vi.spyOn(bare.app.log, 'info');
    const res = PrBriefResponse.parse(
      (await bare.app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief`, payload: { trigger: 'user' } })).json(),
    );
    expect(res.last_failure?.reason).toBe('no_api_key');
    expect(res.brief).toEqual(stored);
    expect(bare.llm.requests).toHaveLength(0);
    const lines = info.mock.calls.map((c) => c[0] as { briefRun?: unknown }).filter((a) => a && 'briefRun' in a);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.briefRun).toMatchObject({ outcome: 'failed', reason: 'no_api_key', requests: 0 });
    await bare.app.close();
    await keyed.app.close();
  });

  it('E37: an OpenAI secret without a GitHub token counts as keyed, and the key never leaks', async () => {
    const key = `sk-${'a1B2'.repeat(8)}`;
    const { app } = await makeApp({ llm: false, secrets: { OPENAI_API_KEY: key } });
    const pr = await seedPr();
    const res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` });
    expect(PrBriefResponse.parse(res.json()).model_key_configured).toBe(true);
    expect(res.body).not.toContain(key);
    await app.close();
  });

  it('NFR7/NFR8: one briefRun line per generation without content; a skipped auto adds none', async () => {
    const { app, llm } = await makeApp();
    const info = vi.spyOn(app.log, 'info');
    const runs = () => info.mock.calls.map((c) => c[0] as { briefRun?: Record<string, unknown> }).filter((a) => a && 'briefRun' in a);
    const pr = await seedPr();
    const ok = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief`, payload: { trigger: 'user' } });
    const summary = ok.json().brief.summary as string;
    expect(runs()).toHaveLength(1);
    const line = runs()[0]!.briefRun!;
    expect(line).toMatchObject({ prId: pr.id, headSha: 'deadbeef1', trigger: 'user', outcome: 'ok', requests: 1 });
    expect(typeof line.durationMs).toBe('number');
    const text = JSON.stringify(line);
    expect(text).not.toContain('Change thing');
    expect(text).not.toContain('@@');
    expect(text).not.toContain(summary);

    llm.mode = 'fail';
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief`, payload: { trigger: 'user' } });
    expect(runs()).toHaveLength(2);
    expect(runs()[1]!.briefRun).toMatchObject({ outcome: 'failed', reason: 'invalid_answer', requests: 2 });

    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/brief`, payload: { trigger: 'auto' } });
    expect(runs()).toHaveLength(2);
    await app.close();
  });

  it('E32: Risk Brief model on OpenRouter without an OpenRouter key → model_key_configured false', async () => {
    const { app } = await makeApp();
    const pr = await seedPr();
    const put = (body: { provider: string; model: string }) =>
      app.inject({ method: 'PUT', url: '/settings', payload: { feature_models: { risk_brief: body } } });
    try {
      expect((await put({ provider: 'openrouter', model: 'z-ai/glm-4.7-flash' })).statusCode).toBe(200);
      const res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/brief` });
      expect(PrBriefResponse.parse(res.json()).model_key_configured).toBe(false);
    } finally {
      // The workspace is shared by the other cases: put the default back.
      await put({ provider: 'openai', model: 'gpt-4.1' });
      await app.close();
    }
  });
});
