import { describe, expect, it } from 'vitest';
import { getFindings } from '../../src/tools/get-findings.js';
import { call, json, makeDeps, text } from '../helpers/deps.js';
import type { FakeHandler } from '../helpers/fake-api.js';
import { agent, finding, pull, repo, review, run, UUID_A, UUID_B } from '../helpers/fixtures.js';

const args = { repo: 'acme/api', pr_number: 3 };

function routes(runs: Array<Record<string, unknown>>, reviews: Array<Record<string, unknown>> = []): Record<string, FakeHandler> {
  return {
    'GET /repos': { json: [repo()] },
    'GET /repos/:id/pulls': { json: [pull(3)] },
    'GET /pulls/:id/runs': { json: runs },
    'GET /pulls/:id/reviews': { json: reviews },
  };
}

const runA2 = run({ run_id: 'a-new', agent_id: UUID_A, ran_at: '2026-11-30T12:00:00Z' });
const runA1 = run({ run_id: 'a-old', agent_id: UUID_A, ran_at: '2026-11-30T09:00:00Z' });
const runB = run({ run_id: 'b', agent_id: UUID_B, agent_name: 'Perf', ran_at: '2026-11-30T10:00:00Z' });
const reviews = [
  review({ id: 'rv-a2', run_id: 'a-new', findings: [finding({ id: 'fa2' })] }),
  review({ id: 'rv-a1', run_id: 'a-old', findings: [finding({ id: 'fa1' })] }),
  review({ id: 'rv-b', run_id: 'b', agent_id: UUID_B, findings: [finding({ id: 'fb', severity: 'WARNING' })] }),
];

describe('get_findings', () => {
  it('returns the latest run per agent', async () => {
    const { deps } = makeDeps(routes([runA2, runA1, runB], reviews));
    const out = json(await call(getFindings, deps, args));
    expect(out).toMatchObject({ repo: 'acme/api', pr_number: 3 });
    expect(out.runs.map((r: { run_id: string }) => r.run_id)).toEqual(['a-new', 'b']);
    expect(out.runs[0].findings[0].id).toBe('fa2');
  });

  it('filters by agent_id', async () => {
    const { deps } = makeDeps(routes([runA2, runA1, runB], reviews));
    const out = json(await call(getFindings, deps, { ...args, agent_id: UUID_B }));
    expect(out.runs.map((r: { run_id: string }) => r.run_id)).toEqual(['b']);
  });

  it('an unknown agent_id is an error that points to list_agents', async () => {
    const { deps } = makeDeps({ ...routes([runA2, runB], reviews), 'GET /agents': { json: [agent()] } });
    for (const agentId of ['no-such-agent', '00000000-0000-4000-8000-000000000000']) {
      const res = await call(getFindings, deps, { ...args, agent_id: agentId });
      expect(res.isError).toBe(true);
      expect(text(res)).toContain(`Agent ${agentId} not found`);
      expect(text(res)).toContain('list_agents');
    }
  });

  it('a known agent with no runs -> empty list plus a run_agent_on_pr hint', async () => {
    const { deps } = makeDeps({ ...routes([runA2], reviews), 'GET /agents': { json: [agent({ id: UUID_B, enabled: false })] } });
    const res = await call(getFindings, deps, { ...args, agent_id: UUID_B });
    expect(res.isError).toBeFalsy();
    const out = json(res);
    expect(out.runs).toEqual([]);
    expect(out.hint).toContain('run_agent_on_pr');
    expect(out.hint).not.toContain('No finished review for this PR');
  });

  it('an agent_id that matches runs does not call GET /agents', async () => {
    const { deps, api } = makeDeps(routes([runA2, runB], reviews));
    await call(getFindings, deps, { ...args, agent_id: UUID_B });
    expect(api.callsTo('GET /agents')).toHaveLength(0);
  });

  it('returns one explicit run', async () => {
    const { deps } = makeDeps(routes([runA2, runA1, runB], reviews));
    const out = json(await call(getFindings, deps, { ...args, run_id: 'a-old' }));
    expect(out.runs).toHaveLength(1);
    expect(out.runs[0].findings[0].id).toBe('fa1');
  });

  it('a foreign run_id is an error', async () => {
    const { deps } = makeDeps(routes([runA2], reviews));
    const res = await call(getFindings, deps, { ...args, run_id: 'nope' });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('omit run_id');
  });

  it('a running run returns its status and a hint, no findings', async () => {
    const { deps, api } = makeDeps(routes([run({ status: 'running' })]));
    const out = json(await call(getFindings, deps, args));
    expect(out.runs[0]).toMatchObject({ status: 'running' });
    expect(out.runs[0].findings).toBeUndefined();
    expect(out.runs[0].hint).toContain('get_findings');
    expect(api.callsTo('GET /pulls/:id/reviews')).toHaveLength(0);
  });

  it('no runs -> empty list plus a hint (not an error)', async () => {
    const { deps } = makeDeps(routes([]));
    const res = await call(getFindings, deps, args);
    expect(res.isError).toBeFalsy();
    const out = json(res);
    expect(out.runs).toEqual([]);
    expect(out.hint).toContain('run_agent_on_pr');
  });

  it('a failed run is one entry with error and hint; other agents still show', async () => {
    const failed = run({ run_id: 'f', agent_id: UUID_B, status: 'failed', error: 'boom' });
    const { deps } = makeDeps(routes([runA2, failed], reviews));
    const res = await call(getFindings, deps, args);
    expect(res.isError).toBeFalsy();
    const out = json(res);
    expect(out.runs[0].status).toBe('done');
    expect(out.runs[1]).toMatchObject({ status: 'failed', error: 'boom' });
    expect(out.runs[1].hint).toContain('Next:');
  });

  it('default limit is 20, or 5 with detail; detail adds rationale and suggestion', async () => {
    const many = Array.from({ length: 30 }, (_, i) => finding({ id: `f${i}`, start_line: i + 1, end_line: i + 1 }));
    const r = routes([runA2], [review({ run_id: 'a-new', findings: many })]);
    const plain = json(await call(getFindings, makeDeps(r).deps, args));
    expect(plain.runs[0].findings).toHaveLength(20);
    expect(plain.runs[0].next_offset).toBe(20);
    expect(plain.runs[0].findings[0].rationale).toBeUndefined();
    const det = json(await call(getFindings, makeDeps(r).deps, { ...args, detail: true }));
    expect(det.runs[0].findings).toHaveLength(5);
    expect(det.runs[0].findings[0].rationale).toBe('User input is concatenated into SQL.');
    const page2 = json(await call(getFindings, makeDeps(r).deps, { ...args, limit: 20, offset: 20 }));
    expect(page2.runs[0].findings).toHaveLength(10);
    expect(page2.runs[0].next_offset).toBeNull();
  });

  it('stays under the 30,000-char budget and marks truncation', async () => {
    const huge = Array.from({ length: 50 }, (_, i) =>
      finding({ id: `f${i}`, start_line: i + 1, end_line: i + 1, rationale: 'r'.repeat(2000), suggestion: 's'.repeat(2000) }),
    );
    const r = routes([runA2], [review({ run_id: 'a-new', findings: huge })]);
    const res = await call(getFindings, makeDeps(r).deps, { ...args, detail: true, limit: 50 });
    expect(text(res).length).toBeLessThanOrEqual(30_000);
    const out = json(res);
    expect(out.truncated).toBe(true);
    expect(out.runs[0].next_offset).toBe(out.runs[0].findings.length);
  });

  it('unknown PR lists known numbers', async () => {
    const { deps } = makeDeps(routes([runA2], reviews));
    const res = await call(getFindings, deps, { ...args, pr_number: 99 });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('#3');
  });

  it('names the base URL when the API is down', async () => {
    const { deps } = makeDeps({}, {}, () => Promise.reject(new TypeError('fetch failed')));
    const res = await call(getFindings, deps, args);
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('./scripts/dev.sh');
  });
});
