import { describe, expect, it } from 'vitest';
import { runAgentOnPr } from '../../src/tools/run-agent-on-pr.js';
import { call, json, makeDeps, text, type Extra } from '../helpers/deps.js';
import type { FakeHandler } from '../helpers/fake-api.js';
import { sseResponse } from '../helpers/fake-api.js';
import { agent, finding, pull, repo, review, run, UUID_A, UUID_B } from '../helpers/fixtures.js';

const args = { repo: 'acme/api', pr_number: 3, agent: UUID_A };
const noSse: FakeHandler = { status: 404, json: { error: { code: 'not_found', message: 'x' } } };

interface Scenario {
  /** Run rows served after the POST (index = poll count since POST). */
  afterPost?: Array<Record<string, unknown>>;
  /** Rows served before the POST (e.g. an in-flight run to join). */
  before?: Array<Record<string, unknown>>;
  findings?: Array<Record<string, unknown>>;
  post?: FakeHandler;
  events?: FakeHandler;
  agents?: Array<Record<string, unknown>>;
}

function routes(s: Scenario = {}): Record<string, FakeHandler> {
  let posted = false;
  let polls = 0;
  const running = run({ status: 'running' });
  const after = s.afterPost ?? [running, running, run()];
  return {
    'GET /agents': { json: s.agents ?? [agent()] },
    'GET /repos': { json: [repo()] },
    'GET /repos/:id/pulls': { json: [pull(3)] },
    'GET /pulls/:id/runs': () => {
      if (!posted) return { json: s.before ?? [] };
      const row = after[Math.min(polls++, after.length - 1)];
      return { json: [row] };
    },
    'POST /pulls/:id/review': (s.post as FakeHandler | undefined) ?? (() => {
      posted = true;
      return { json: { pr_id: 'pr-3', runs: [{ run_id: 'run-1', agent_id: UUID_A, agent_name: 'Security Reviewer' }], reviews: [] } };
    }),
    'GET /runs/:id/events': s.events ?? noSse,
    'GET /pulls/:id/reviews': { json: [review({ findings: s.findings ?? [finding()] })] },
  };
}

describe('run_agent_on_pr', () => {
  it('AC5: one call does agent check -> resolve -> runs -> POST -> wait -> reviews', async () => {
    const { deps, api } = makeDeps(routes());
    const res = await call(runAgentOnPr, deps, args);
    expect(res.isError).toBeFalsy();
    const out = json(res);
    expect(out).toMatchObject({ run_id: 'run-1', status: 'done', verdict: 'request_changes', score: 40, total: 1 });
    expect(out.counts).toEqual({ CRITICAL: 1, WARNING: 0, SUGGESTION: 0 });
    expect(out.findings[0]).toMatchObject({ id: 'f-1', file: 'src/db.ts', lines: '10-14' });
    expect(out.joined_existing_run).toBeUndefined();
    const order = api.calls.map((c) => `${c.method} ${c.path}`);
    expect(order.slice(0, 5)).toEqual([
      'GET /agents', 'GET /repos', 'GET /repos/repo-1/pulls', 'GET /pulls/pr-3/runs', 'POST /pulls/pr-3/review',
    ]);
    expect(order.at(-1)).toBe('GET /pulls/pr-3/reviews');
    expect(api.callsTo('POST /pulls/:id/review')[0]?.body).toEqual({ agentId: UUID_A });
  });

  it.each([
    ['a name instead of an id', { agent: 'Security Reviewer' }, {}, 'list_agents'],
    ['an unknown id', { agent: UUID_B }, {}, 'list_agents'],
    ['a disabled agent', {}, { agents: [agent({ enabled: false })] }, 'Agents page'],
  ])('AC13: rejects %s without POSTing', async (_n, over, scenario, keyword) => {
    const { deps, api } = makeDeps(routes(scenario));
    const res = await call(runAgentOnPr, deps, { ...args, ...over });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain(keyword);
    expect(api.callsTo('POST /pulls/:id/review')).toHaveLength(0);
  });

  it('AC14: joins an in-flight run of the same agent instead of POSTing', async () => {
    const { deps, api } = makeDeps({
      ...routes(),
      'GET /pulls/:id/runs': (() => {
        let n = 0;
        return () => ({ json: [n++ < 1 ? run({ status: 'running', run_id: 'run-9' }) : run({ run_id: 'run-9' })] });
      })(),
      'GET /pulls/:id/reviews': { json: [review({ run_id: 'run-9' })] },
    });
    const res = await call(runAgentOnPr, deps, args);
    expect(api.callsTo('POST /pulls/:id/review')).toHaveLength(0);
    expect(json(res)).toMatchObject({ run_id: 'run-9', status: 'done', joined_existing_run: true });
  });

  it('does not join a running run of a different agent', async () => {
    const { deps, api } = makeDeps(routes({ before: [run({ status: 'running', agent_id: UUID_B, run_id: 'other' })] }));
    const res = await call(runAgentOnPr, deps, args);
    expect(api.callsTo('POST /pulls/:id/review')).toHaveLength(1);
    expect(json(res).joined_existing_run).toBeUndefined();
  });

  it('failed run with a missing provider key points to Settings', async () => {
    const { deps } = makeDeps(routes({ afterPost: [run({ status: 'failed', error: 'OPENAI_API_KEY is not configured' })] }));
    const res = await call(runAgentOnPr, deps, args);
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('OPENAI_API_KEY is not configured');
    expect(text(res)).toContain('Settings');
  });

  it('cancelled run is an error', async () => {
    const { deps } = makeDeps(routes({ afterPost: [run({ status: 'cancelled' })] }));
    const res = await call(runAgentOnPr, deps, args);
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('was cancelled');
  });

  it('429 on POST names the rate limit and retry-after', async () => {
    const { deps } = makeDeps(
      routes({ post: { status: 429, json: { error: { code: 'rate_limited', message: 'slow' } }, headers: { 'retry-after': '30' } } }),
    );
    const res = await call(runAgentOnPr, deps, args);
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('10 runs/min');
    expect(text(res)).toContain('30 s');
    expect(text(res)).toContain('get_findings');
  });

  it('AC15: timeout returns isError:false, status running and a get_findings hint', async () => {
    const { deps } = makeDeps(routes({ afterPost: [run({ status: 'running' })] }), { DEVDIGEST_MCP_RUN_TIMEOUT_MS: '60000' });
    const res = await call(runAgentOnPr, deps, args);
    expect(res.isError).toBeFalsy();
    const out = json(res);
    expect(out).toMatchObject({ status: 'running', run_id: 'run-1' });
    expect(out.hint).toContain('Still running after 1 min');
    expect(out.hint).toContain('get_findings');
  });

  it('AC15: a client abort stops waiting and never cancels the server run', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const { deps, api } = makeDeps(routes({ afterPost: [run({ status: 'running' })] }));
    const res = await call(runAgentOnPr, deps, args, { signal: ctrl.signal });
    expect(res.isError).toBeFalsy();
    expect(json(res).status).toBe('running');
    expect(api.calls.some((c) => c.path.endsWith('/cancel'))).toBe(false);
  });

  it('AC23: drill-down hint for CRITICAL, general hint for lower severities, none for 0 findings', async () => {
    const critical = json(await call(runAgentOnPr, makeDeps(routes()).deps, args));
    expect(critical.hint).toContain("min_severity:'CRITICAL', detail:true");

    const warning = json(await call(runAgentOnPr, makeDeps(routes({ findings: [finding({ severity: 'WARNING' })] })).deps, args));
    expect(warning.hint).toContain('detail:true');
    expect(warning.hint).not.toContain('CRITICAL');

    const none = json(await call(runAgentOnPr, makeDeps(routes({ findings: [] })).deps, args));
    expect(none.hint).toBeUndefined();
    expect(none.findings).toEqual([]);
  });

  it('applies min_severity but keeps unfiltered counts', async () => {
    const findings = [finding(), finding({ id: 'w', severity: 'WARNING' }), finding({ id: 's', severity: 'SUGGESTION' })];
    const out = json(await call(runAgentOnPr, makeDeps(routes({ findings })).deps, { ...args, min_severity: 'WARNING' }));
    expect(out.total).toBe(2);
    expect(out.counts).toEqual({ CRITICAL: 1, WARNING: 1, SUGGESTION: 1 });
  });

  it('sends progress notifications only when a progress token is present', async () => {
    const frames = ['one', 'two'].map(
      (msg, i) => `event: info\ndata: ${JSON.stringify({ runId: 'run-1', seq: i, kind: 'info', msg, t: '0' })}\n\n`,
    );
    const mk = () => routes({ events: { response: sseResponse(frames, { end: false }) }, afterPost: [run({ status: 'running' }), run({ status: 'running' }), run({ status: 'running' }), run()] });

    const sent: Array<{ params: { progress: number; message: string; progressToken: unknown } }> = [];
    const extra: Extra = { _meta: { progressToken: 'tok' }, sendNotification: (n) => { sent.push(n as never); return Promise.resolve(); } };
    await call(runAgentOnPr, makeDeps(mk()).deps, args, extra);
    const events = sent.filter((n) => !n.params.message.startsWith('waiting for'));
    expect(events.map((n) => n.params.message)).toEqual(['one', 'two']);
    expect(sent.map((n) => n.params.progress)).toEqual(sent.map((_, i) => i + 1));
    expect(sent.every((n) => n.params.progressToken === 'tok')).toBe(true);

    const silent: unknown[] = [];
    await call(runAgentOnPr, makeDeps(mk()).deps, args, { sendNotification: (n) => { silent.push(n); return Promise.resolve(); } });
    expect(silent).toHaveLength(0);
  });

  it('survives a failing notification channel', async () => {
    const frames = [`event: info\ndata: ${JSON.stringify({ runId: 'run-1', seq: 1, kind: 'info', msg: 'x', t: '0' })}\n\n`];
    const r = routes({ events: { response: sseResponse(frames, { end: false }) }, afterPost: [run({ status: 'running' }), run({ status: 'running' }), run({ status: 'running' }), run()] });
    const res = await call(runAgentOnPr, makeDeps(r).deps, args, {
      _meta: { progressToken: 1 },
      sendNotification: () => Promise.reject(new Error('closed')),
    });
    expect(json(res).status).toBe('done');
  });
});
