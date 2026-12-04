import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('Project Context routes', () => {
  let pg: PgFixture;
  let work: string;
  let clone: string;
  let repoId: string;
  let repoBId: string;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    ({ workspaceId } = await seed(pg.handle.db));
    work = await realpath(await mkdtemp(join(tmpdir(), 'dd-ctx-it-')));
    clone = join(work, 'clone');
    await mkdir(join(clone, '.git'), { recursive: true });
    await mkdir(join(clone, 'docs/specs'), { recursive: true });
    await writeFile(join(clone, 'README.md'), '# hi');
    await writeFile(join(clone, 'docs/specs/a.md'), '# spec');
    const db = pg.handle.db;
    const [a] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'ctx-a', fullName: 'acme/ctx-a', clonePath: clone })
      .returning();
    const [b] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'ctx-b', fullName: 'acme/ctx-b' })
      .returning();
    repoId = a!.id;
    repoBId = b!.id;
  });
  afterAll(async () => {
    await pg?.stop();
    if (work) await rm(work, { recursive: true, force: true });
  });

  function makeApp() {
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    return buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient({ showFiles: { 'README.md': '# hi' } }), github: new MockGitHubClient() },
    });
  }

  async function makeAgent(app: Awaited<ReturnType<typeof makeApp>>, name: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name, provider: 'openai', model: 'gpt-4.1', system_prompt: 'review' },
    });
    return res.json().id as string;
  }

  it('lists docs with types, tokens, used_by (AC1, AC4, AC5) and reports not_ready (AC38)', async () => {
    const app = await makeApp();
    const agentId = await makeAgent(app, 'ctx-list');
    await app.inject({
      method: 'PUT',
      url: `/agents/${agentId}/context`,
      payload: { repo_id: repoId, paths: ['docs/specs/a.md'] },
    });
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/context` });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('ready');
    expect(body.roots).toEqual(['**/*.md']);
    const spec = body.docs.find((x: { path: string }) => x.path === 'docs/specs/a.md');
    expect(spec).toMatchObject({ type: 'specs', folder: 'docs/specs', readable: true, used_by: { agents: 1, skills: 0 } });
    expect(spec.tokens).toBeGreaterThan(0);
    expect(body.docs.find((x: { path: string }) => x.path === 'README.md').used_by).toEqual({ agents: 0, skills: 0 });

    const notReady = await app.inject({ method: 'GET', url: `/repos/${repoBId}/context` });
    expect(notReady.json()).toMatchObject({ status: 'not_ready', docs: [] });
    await app.close();
  });

  it('PUT roots narrows the listing; an invalid list is 422 and the old roots stay (AC9, AC11)', async () => {
    const app = await makeApp();
    const ok = await app.inject({
      method: 'PUT',
      url: `/repos/${repoId}/context/roots`,
      payload: { roots: ['docs/**/*.md'] },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().docs.map((x: { path: string }) => x.path)).toEqual(['docs/specs/a.md']);

    const bad = await app.inject({ method: 'PUT', url: `/repos/${repoId}/context/roots`, payload: { roots: [] } });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error.code).toBe('invalid_context_roots');
    const after = await app.inject({ method: 'GET', url: `/repos/${repoId}/context` });
    expect(after.json().roots).toEqual(['docs/**/*.md']);

    await app.inject({ method: 'PUT', url: `/repos/${repoId}/context/roots`, payload: { roots: ['**/*.md'] } });
    await app.close();
  });

  it('POST doc: 201, then 409, overwrite 201, non-md 422, over 1 MB 413 (AC12, AC14, AC15, NFR6)', async () => {
    const app = await makeApp();
    const url = `/repos/${repoId}/context/docs`;
    const payload = { folder: 'docs', name: 'new.md', content: '# new' };
    expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(201);
    const again = await app.inject({ method: 'POST', url, payload });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('context_doc_exists');
    expect((await app.inject({ method: 'POST', url, payload: { ...payload, overwrite: true } })).statusCode).toBe(201);
    const txt = await app.inject({ method: 'POST', url, payload: { ...payload, name: 'a.txt' } });
    expect(txt.statusCode).toBe(422);
    expect(txt.json().error.code).toBe('context_path_rejected');
    const big = await app.inject({
      method: 'POST',
      url,
      payload: { ...payload, name: 'big.md', content: 'x'.repeat(1_048_577) },
    });
    expect(big.statusCode).toBe(413);
    expect(big.json().error.details).toEqual({ limit_bytes: 1_048_576 });
    await app.close();
  });

  it('GET doc content (AC3) and 422 for an unsafe path', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/context/doc?path=docs/specs/a.md` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ path: 'docs/specs/a.md', content: '# spec', type: 'specs' });
    const bad = await app.inject({ method: 'GET', url: `/repos/${repoId}/context/doc?path=../x.md` });
    expect(bad.statusCode).toBe(422);
    await app.close();
  });

  it('agent attachments: last write wins, per repo, cascade on agent delete (AC18, E2, E10)', async () => {
    const app = await makeApp();
    const agentId = await makeAgent(app, 'ctx-agent');
    const put = (paths: string[]) =>
      app.inject({ method: 'PUT', url: `/agents/${agentId}/context`, payload: { repo_id: repoId, paths } });
    await put(['README.md', 'docs/specs/a.md']);
    const second = await put(['docs/specs/a.md', 'README.md']);
    expect(second.json().attached.map((x: { path: string }) => x.path)).toEqual(['docs/specs/a.md', 'README.md']);
    const other = await app.inject({ method: 'GET', url: `/agents/${agentId}/context?repo_id=${repoBId}` });
    expect(other.json().attached).toEqual([]);

    const rows = () => pg.handle.db.select().from(t.agentContextDocs).where(eq(t.agentContextDocs.agentId, agentId));
    expect(await rows()).toHaveLength(2);
    await pg.handle.db.delete(t.agents).where(eq(t.agents.id, agentId));
    expect(await rows()).toHaveLength(0);
    await app.close();
  });

  it('skill context round-trip (AC25)', async () => {
    const app = await makeApp();
    const skill = (
      await app.inject({
        method: 'POST',
        url: '/skills',
        payload: { name: 'ctx-skill', description: 'd', type: 'convention', source: 'manual', enabled: true, body: '# b' },
      })
    ).json();
    const put = await app.inject({
      method: 'PUT',
      url: `/skills/${skill.id}/context`,
      payload: { repo_id: repoId, paths: ['README.md'] },
    });
    expect(put.statusCode).toBe(200);
    const get = await app.inject({ method: 'GET', url: `/skills/${skill.id}/context?repo_id=${repoId}` });
    expect(get.json().attached).toEqual([{ path: 'README.md', state: 'ok' }]);
    const missing = await app.inject({
      method: 'GET',
      url: `/skills/00000000-0000-4000-8000-000000000000/context?repo_id=${repoId}`,
    });
    expect(missing.statusCode).toBe(404);
    await app.close();
  });
});
