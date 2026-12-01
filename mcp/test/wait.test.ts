import { describe, expect, it } from 'vitest';
import { createApiClient } from '../src/api/client.js';
import { waitForRun, type WaitOptions } from '../src/wait.js';
import { createFakeApi, sseResponse, type FakeApi, type FakeHandler } from './helpers/fake-api.js';
import { hangingSleep, makeClock } from './helpers/clock.js';
import { run } from './helpers/fixtures.js';

const frame = (seq: number, msg: string): string =>
  `event: info\ndata: ${JSON.stringify({ runId: 'run-1', seq, kind: 'info', msg, t: '00.0' })}\n\n`;

/** listRuns answers `running` for the first `runningPolls` calls, then `final`. */
function runsRoute(runningPolls: number, final: Record<string, unknown> = { status: 'done' }): FakeHandler {
  let n = 0;
  return () => ({ json: [run(n++ < runningPolls ? { status: 'running' } : final)] });
}

function setup(routes: Record<string, FakeHandler>, over: Partial<WaitOptions> = {}) {
  const api: FakeApi = createFakeApi(routes);
  const client = createApiClient({ baseUrl: new URL('http://127.0.0.1:3001'), fetch: api.fetch });
  const clock = makeClock();
  const sleeps: number[] = [];
  const progress: Array<[string, number]> = [];
  const opts: WaitOptions = {
    api: client,
    prId: 'pr-3',
    runId: 'run-1',
    label: 'Sec',
    onProgress: (m, n) => progress.push([m, n]),
    now: clock.now,
    sleep: (ms, s) => {
      sleeps.push(ms);
      return clock.sleep(ms, s);
    },
    timeoutMs: 15 * 60_000,
    ...over,
  };
  return { api, opts, sleeps, progress, clock };
}

const noSse: FakeHandler = { status: 404, json: { error: { code: 'not_found', message: 'x' } } };

describe('waitForRun', () => {
  it('turns SSE events into progress with a strictly increasing counter; polling ends the wait', async () => {
    const { opts, progress } = setup({
      'GET /runs/:id/events': { response: sseResponse([frame(1, 'reading diff'), frame(2, 'calling model')], { end: false }) },
      'GET /pulls/:id/runs': runsRoute(4),
    });
    const out = await waitForRun(opts);
    expect(out.kind).toBe('ended');
    const events = progress.filter(([m]) => !m.startsWith('waiting for'));
    expect(events.map(([m]) => m)).toEqual(['reading diff', 'calling model']);
    expect(events.map(([, n]) => n)).toEqual([1, 2]);
    expect(progress.map(([, n]) => n)).toEqual(progress.map((_, i) => i + 1));
  });

  it('truncates progress messages to 120 chars', async () => {
    const { opts, progress } = setup({
      'GET /runs/:id/events': { response: sseResponse([frame(1, 'm'.repeat(500))], { end: false }) },
      'GET /pulls/:id/runs': runsRoute(4),
    });
    await waitForRun(opts);
    expect(progress[0]?.[0]).toHaveLength(120);
  });

  it('polls immediately when the SSE stream ends (no timer needed)', async () => {
    const { api, opts } = setup(
      {
        'GET /runs/:id/events': { response: sseResponse([frame(1, 'done')]) },
        'GET /pulls/:id/runs': runsRoute(1),
      },
      { sleep: hangingSleep },
    );
    const out = await waitForRun(opts);
    expect(out.kind).toBe('ended');
    expect(api.callsTo('GET /pulls/:id/runs')).toHaveLength(2);
  });

  it('polls every 15 s while SSE is alive and every 5 s when SSE is down', async () => {
    const alive = setup({
      'GET /runs/:id/events': { response: sseResponse([], { end: false }) },
      'GET /pulls/:id/runs': runsRoute(3),
    });
    await waitForRun(alive.opts);
    expect(alive.sleeps.filter((ms) => ms === 15_000).length).toBeGreaterThan(0);

    const down = setup({ 'GET /runs/:id/events': noSse, 'GET /pulls/:id/runs': runsRoute(3) });
    await waitForRun(down.opts);
    expect(down.sleeps).toEqual([5_000, 5_000, 5_000]);
  });

  it('sends a heartbeat after 30 s without events', async () => {
    const { opts, progress } = setup({
      'GET /runs/:id/events': { response: sseResponse([], { end: false }) },
      'GET /pulls/:id/runs': runsRoute(5),
    });
    await waitForRun(opts);
    expect(progress.length).toBeGreaterThan(0);
    expect(progress[0]?.[0]).toBe('waiting for Sec (30s)');
    expect(progress.map(([, n]) => n)).toEqual(progress.map((_, i) => i + 1));
  });

  it('backs off on 429 using retry-after', async () => {
    let n = 0;
    const { opts, sleeps } = setup({
      'GET /runs/:id/events': noSse,
      'GET /pulls/:id/runs': () =>
        n++ === 0
          ? { status: 429, json: { error: { code: 'rate_limited', message: 'slow' } }, headers: { 'retry-after': '20' } }
          : { json: [run()] },
    });
    expect((await waitForRun(opts)).kind).toBe('ended');
    expect(sleeps[0]).toBe(20_000);
  });

  it('returns lost after 60 s of an unreachable API', async () => {
    const api = createFakeApi({ 'GET /runs/:id/events': noSse });
    const client = createApiClient({
      baseUrl: new URL('http://127.0.0.1:3001'),
      fetch: (input, init) => (String(input).includes('/pulls/') ? Promise.reject(new TypeError('refused')) : api.fetch(input, init)),
    });
    const { opts, clock } = setup({});
    const out = await waitForRun({ ...opts, api: client });
    expect(out.kind).toBe('lost');
    expect(clock.elapsed()).toBeGreaterThanOrEqual(60_000);
  });

  it('times out while the run keeps running', async () => {
    const { opts, clock } = setup(
      { 'GET /runs/:id/events': noSse, 'GET /pulls/:id/runs': runsRoute(Infinity) },
      { timeoutMs: 60_000 },
    );
    expect((await waitForRun(opts)).kind).toBe('timeout');
    expect(clock.elapsed()).toBeGreaterThanOrEqual(60_000);
  });

  it('returns deleted when the run vanishes from the list', async () => {
    const { opts } = setup({ 'GET /runs/:id/events': noSse, 'GET /pulls/:id/runs': { json: [] } });
    expect((await waitForRun(opts)).kind).toBe('deleted');
  });

  it('reports the final run on failure too', async () => {
    const { opts } = setup({
      'GET /runs/:id/events': noSse,
      'GET /pulls/:id/runs': runsRoute(1, { status: 'failed', error: 'boom' }),
    });
    const out = await waitForRun(opts);
    expect(out).toMatchObject({ kind: 'ended', run: { status: 'failed', error: 'boom' } });
  });

  it('aborts without ever calling /cancel', async () => {
    const ctrl = new AbortController();
    const { api, opts } = setup(
      { 'GET /runs/:id/events': noSse, 'GET /pulls/:id/runs': runsRoute(Infinity) },
      {
        signal: ctrl.signal,
        sleep: () => {
          ctrl.abort();
          return Promise.resolve();
        },
      },
    );
    expect((await waitForRun(opts)).kind).toBe('aborted');
    expect(api.calls.some((c) => c.path.endsWith('/cancel'))).toBe(false);
  });

  it('propagates unexpected errors (contract mismatch)', async () => {
    const { opts } = setup({ 'GET /runs/:id/events': noSse, 'GET /pulls/:id/runs': { json: { not: 'a list' } } });
    await expect(waitForRun(opts)).rejects.toMatchObject({ name: 'ContractMismatch' });
  });
});
