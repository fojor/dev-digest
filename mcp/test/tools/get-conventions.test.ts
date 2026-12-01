import { describe, expect, it } from 'vitest';
import { getConventions } from '../../src/tools/get-conventions.js';
import { call, json, makeDeps, text } from '../helpers/deps.js';
import { candidate, repo } from '../helpers/fixtures.js';

const scan = { scanned_at: '2026-11-30T10:00:00Z', sample_count: 4 };
const withList = (list: unknown) => ({
  'GET /repos': { json: [repo()] },
  'GET /repos/:id/conventions': { json: list },
});

describe('get_conventions', () => {
  it('returns accepted conventions with the repo name', async () => {
    const { deps, api } = makeDeps(withList({ scan, scanning: false, candidates: [candidate(), candidate({ id: 'p', status: 'pending' })] }));
    const out = json(await call(getConventions, deps, { repo: 'https://github.com/Acme/API.git' }));
    expect(out).toMatchObject({ repo: 'acme/api', total: 1, pending: 1, scanning: false, scan });
    expect(out.conventions).toEqual([{ rule: 'Use named exports', category: 'style', evidence: 'src/a.ts:3-5' }]);
    expect(api.callsTo('GET /repos/:id/conventions')[0]?.params.id).toBe('repo-1');
  });

  it.each([
    ['never scanned', { scan: null, scanning: false, candidates: [] }, 'Never scanned'],
    ['scanning', { scan, scanning: true, candidates: [] }, 'scan is running'],
    ['0 accepted', { scan, scanning: false, candidates: [candidate({ status: 'pending' })] }, '1 pending'],
  ])('hint for %s', async (_n, list, needle) => {
    const { deps } = makeDeps(withList(list));
    const out = json(await call(getConventions, deps, { repo: 'acme/api' }));
    expect(out.hint).toContain(needle);
    expect(out.hint).toContain('Next:');
  });

  it('pages', async () => {
    const cands = [1, 2, 3].map((n) => candidate({ id: `c${n}`, rule: `r${n}` }));
    const { deps } = makeDeps(withList({ scan, scanning: false, candidates: cands }));
    const out = json(await call(getConventions, deps, { repo: 'acme/api', limit: 2, offset: 1 }));
    expect(out.conventions.map((c: { rule: string }) => c.rule)).toEqual(['r2', 'r3']);
    expect(out.next_offset).toBeNull();
  });

  it('stays within 30,000 chars with long rules, with a correct next_offset', async () => {
    const many = Array.from({ length: 100 }, (_, i) => candidate({ id: `c${i}`, rule: `${i}:${'r'.repeat(990)}`, original_rule: 'x' }));
    const { deps } = makeDeps(withList({ scan, scanning: false, candidates: many }));
    const res = await call(getConventions, deps, { repo: 'acme/api', limit: 100, offset: 10 });
    expect(text(res).length).toBeLessThanOrEqual(30_000);
    const out = json(res);
    expect(out.truncated).toBe(true);
    expect(out.total).toBe(100);
    expect(out.conventions[0].rule.startsWith('10:')).toBe(true);
    expect(out.next_offset).toBe(10 + out.conventions.length);
    // continuing from next_offset yields the next rule
    const next = json(await call(getConventions, deps, { repo: 'acme/api', limit: 1, offset: out.next_offset }));
    expect(next.conventions[0].rule.startsWith(`${out.next_offset}:`)).toBe(true);
  });

  it('unknown repo -> actionable error listing known repos', async () => {
    const { deps } = makeDeps(withList({ scan, scanning: false, candidates: [] }));
    const res = await call(getConventions, deps, { repo: 'x/y' });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('acme/api');
    expect(text(res)).toContain('Add repository');
  });

  it.each([
    ['conventions_repo_not_indexed', 409, 'Indexed badge'],
    ['conventions_scan_in_progress', 409, 'get_conventions'],
  ])('maps %s', async (code, status, keyword) => {
    const { deps } = makeDeps({
      'GET /repos': { json: [repo()] },
      'GET /repos/:id/conventions': { status, json: { error: { code, message: 'm' } } },
    });
    const res = await call(getConventions, deps, { repo: 'acme/api' });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain(keyword);
  });

  it('reports an unreachable API', async () => {
    const { deps } = makeDeps({}, {}, () => Promise.reject(new TypeError('fetch failed')));
    const res = await call(getConventions, deps, { repo: 'acme/api' });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('http://127.0.0.1:3001');
    expect(text(res)).toContain('./scripts/dev.sh');
  });
});
