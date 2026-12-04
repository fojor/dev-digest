import { describe, expect, it } from 'vitest';
import { getBlastRadius } from '../../src/tools/get-blast-radius.js';
import { call, json, makeDeps, text } from '../helpers/deps.js';
import { blast, pull, repo } from '../helpers/fixtures.js';

const routes = (body: unknown) => ({
  'GET /repos': { json: [repo()] },
  'GET /repos/:id/pulls': { json: [pull(3)] },
  'GET /pulls/:id/blast': { json: body },
});

describe('get_blast_radius', () => {
  it('returns the same map as the API (downstream, stats), without facts_by_file', async () => {
    const body = blast();
    const { deps, api } = makeDeps(routes(body));
    const res = await call(getBlastRadius, deps, { repo: 'acme/api', pr_number: 3 });
    expect(res.isError).toBeFalsy();
    const out = json(res);
    expect(out.downstream).toEqual(body.downstream);
    expect(out.changed_symbols).toEqual(body.changed_symbols);
    expect(out.stats).toEqual(body.stats);
    expect(out).toMatchObject({ repo: 'acme/api', pr_number: 3, degraded: false, reason: null, indexed_sha: 'idx123' });
    expect(out.facts_by_file).toBeUndefined();
    expect(out.hint).toBeUndefined();
    expect(api.callsTo('GET /pulls/:id/blast')[0]?.params.id).toBe('pr-3');
  });

  it('unknown PR -> pr_not_found text with the known numbers', async () => {
    const { deps } = makeDeps(routes(blast()));
    const res = await call(getBlastRadius, deps, { repo: 'acme/api', pr_number: 99 });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('#3');
  });

  it('a degraded map is a success with a resync hint', async () => {
    const { deps } = makeDeps(routes(blast({ degraded: true, reason: 'index_partial' })));
    const res = await call(getBlastRadius, deps, { repo: 'acme/api', pr_number: 3 });
    expect(res.isError).toBeFalsy();
    expect(json(res)).toMatchObject({ degraded: true, reason: 'index_partial' });
    expect(json(res).hint).toContain('resync');
  });

  it('no callers and not degraded -> says so', async () => {
    const { deps } = makeDeps(routes(blast({ downstream: [] })));
    expect(json(await call(getBlastRadius, deps, { repo: 'acme/api', pr_number: 3 })).hint).toContain('No callers');
  });

  it('a malformed body -> contract mismatch text', async () => {
    const { deps } = makeDeps(routes({ nope: true }));
    const res = await call(getBlastRadius, deps, { repo: 'acme/api', pr_number: 3 });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('contract mismatch');
  });
});
