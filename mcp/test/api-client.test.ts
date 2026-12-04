import { describe, expect, it } from 'vitest';
import { createApiClient } from '../src/api/client.js';
import { ApiHttpError, ApiUnreachable, ContractMismatch } from '../src/errors.js';
import { createFakeApi } from './helpers/fake-api.js';
import { blast } from './helpers/fixtures.js';

const base = new URL('http://127.0.0.1:3001');

const agent = {
  id: 'a1',
  name: 'Sec',
  description: 'd',
  provider: 'openai',
  model: 'gpt',
  system_prompt: 'p',
  enabled: true,
  version: 1,
};

describe('api client getBlast', () => {
  it('parses a valid body and rejects a contract mismatch', async () => {
    const api = createFakeApi({ 'GET /pulls/:id/blast': { json: blast() } });
    const client = createApiClient({ baseUrl: base, fetch: api.fetch });
    expect((await client.getBlast('pr-3')).stats.callers).toBe(1);
    api.set('GET /pulls/:id/blast', { json: { pr_id: 'x' } });
    await expect(client.getBlast('pr-3')).rejects.toBeInstanceOf(ContractMismatch);
  });
});

describe('api client', () => {
  it('parses a valid list and sends no Origin header', async () => {
    const api = createFakeApi({ 'GET /agents': { json: [agent] } });
    const client = createApiClient({ baseUrl: base, fetch: api.fetch });
    const agents = await client.listAgents();
    expect(agents[0]?.name).toBe('Sec');
    expect(agents[0]?.strategy).toBe('single-pass');
    expect(api.calls[0]?.headers.origin).toBeUndefined();
  });

  it('posts the review body as JSON', async () => {
    const api = createFakeApi({ 'POST /pulls/:id/review': { json: { pr_id: 'p', runs: [], reviews: [] } } });
    const client = createApiClient({ baseUrl: base, fetch: api.fetch });
    await client.startReview('p1', 'a1');
    expect(api.calls[0]?.body).toEqual({ agentId: 'a1' });
    expect(api.calls[0]?.params.id).toBe('p1');
  });

  it('maps non-JSON success to ContractMismatch', async () => {
    const api = createFakeApi({ 'GET /agents': { text: '<html>' } });
    const client = createApiClient({ baseUrl: base, fetch: api.fetch });
    await expect(client.listAgents()).rejects.toBeInstanceOf(ContractMismatch);
  });

  it('maps a wrong shape to ContractMismatch', async () => {
    const api = createFakeApi({ 'GET /agents': { json: [{ id: 1 }] } });
    const client = createApiClient({ baseUrl: base, fetch: api.fetch });
    await expect(client.listAgents()).rejects.toBeInstanceOf(ContractMismatch);
  });

  it('parses the error envelope', async () => {
    const api = createFakeApi({
      'GET /repos': { status: 404, json: { error: { code: 'repo_not_found', message: 'nope', details: [1] } } },
    });
    const client = createApiClient({ baseUrl: base, fetch: api.fetch });
    await expect(client.listRepos()).rejects.toMatchObject({ status: 404, code: 'repo_not_found', message: 'nope' });
  });

  it('falls back when the error body is not an envelope and reads retry-after on 429', async () => {
    const api = createFakeApi({ 'GET /repos': { status: 429, text: 'slow down', headers: { 'retry-after': '12' } } });
    const client = createApiClient({ baseUrl: base, fetch: api.fetch, sleep: () => Promise.resolve() });
    const err = await client.listRepos().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiHttpError);
    expect(err).toMatchObject({ status: 429, code: 'http_429', retryAfterS: 12 });
  });

  describe('429 on reads', () => {
    const tooMany = (retryAfter?: string) => ({
      status: 429,
      json: { error: { code: 'rate_limited', message: 'slow' } },
      headers: retryAfter ? { 'retry-after': retryAfter } : undefined,
    });

    it('retries once after min(retry-after, 5 s) and succeeds on the second attempt', async () => {
      let n = 0;
      const api = createFakeApi({ 'GET /agents': () => (n++ === 0 ? tooMany('2') : { json: [agent] }) });
      const sleeps: number[] = [];
      const client = createApiClient({ baseUrl: base, fetch: api.fetch, sleep: (ms) => (sleeps.push(ms), Promise.resolve()) });
      expect(await client.listAgents()).toHaveLength(1);
      expect(api.callsTo('GET /agents')).toHaveLength(2);
      expect(sleeps).toEqual([2_000]);
    });

    it('caps the wait at 5 s and defaults to 5 s without retry-after', async () => {
      const sleeps: number[] = [];
      const sleep = (ms: number): Promise<void> => (sleeps.push(ms), Promise.resolve());
      for (const header of ['30', undefined]) {
        const api = createFakeApi({ 'GET /repos': tooMany(header) });
        await createApiClient({ baseUrl: base, fetch: api.fetch, sleep }).listRepos().catch(() => undefined);
      }
      expect(sleeps).toEqual([5_000, 5_000]);
    });

    it('returns the 429 error after the second 429', async () => {
      const api = createFakeApi({ 'GET /repos': tooMany('1') });
      const client = createApiClient({ baseUrl: base, fetch: api.fetch, sleep: () => Promise.resolve() });
      await expect(client.listRepos()).rejects.toMatchObject({ status: 429, retryAfterS: 1 });
      expect(api.callsTo('GET /repos')).toHaveLength(2);
    });

    it('listRuns can opt out of the retry (the wait loop backs off itself)', async () => {
      const api = createFakeApi({ 'GET /pulls/:id/runs': tooMany('1') });
      const client = createApiClient({ baseUrl: base, fetch: api.fetch, sleep: () => Promise.resolve() });
      await expect(client.listRuns('p', { retry: false })).rejects.toMatchObject({ status: 429 });
      expect(api.callsTo('GET /pulls/:id/runs')).toHaveLength(1);
    });

    it('never retries POST /pulls/:id/review', async () => {
      const api = createFakeApi({ 'POST /pulls/:id/review': tooMany('1') });
      const sleeps: number[] = [];
      const client = createApiClient({ baseUrl: base, fetch: api.fetch, sleep: (ms) => (sleeps.push(ms), Promise.resolve()) });
      await expect(client.startReview('p', 'a')).rejects.toMatchObject({ status: 429, retryAfterS: 1 });
      expect(api.callsTo('POST /pulls/:id/review')).toHaveLength(1);
      expect(sleeps).toEqual([]);
    });
  });

  it('maps a thrown fetch to ApiUnreachable naming the base URL', async () => {
    const client = createApiClient({
      baseUrl: base,
      fetch: () => Promise.reject(new TypeError('fetch failed')),
    });
    const err = await client.listAgents().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiUnreachable);
    expect((err as ApiUnreachable).baseUrl).toBe('http://127.0.0.1:3001');
  });

  it('openRunEvents returns the raw response with an event-stream accept header', async () => {
    const api = createFakeApi({ 'GET /runs/:id/events': { status: 404, json: {} } });
    const client = createApiClient({ baseUrl: base, fetch: api.fetch });
    const res = await client.openRunEvents('r1', new AbortController().signal);
    expect(res.status).toBe(404);
    expect(api.calls[0]?.headers.accept).toBe('text/event-stream');
  });
});
