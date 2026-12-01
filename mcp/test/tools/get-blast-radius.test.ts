import { describe, expect, it } from 'vitest';
import { getBlastRadius } from '../../src/tools/get-blast-radius.js';
import { call, makeDeps, text } from '../helpers/deps.js';

describe('get_blast_radius', () => {
  it.each([
    { repo: 'acme/api', pr_number: 3 },
    { repo: 'acme/api', changed_files: ['a.ts'] },
    { repo: 'acme/api', pr_number: 3, changed_files: ['a.ts', 'b.ts'] },
  ])('makes no HTTP call and returns isError for %j', async (args) => {
    const { deps, api } = makeDeps({});
    const res = await call(getBlastRadius, deps, args);
    expect(api.calls).toHaveLength(0);
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('not implemented yet');
    expect(text(res)).toContain('do not infer impact');
    expect(text(res)).toContain('get_findings');
  });
});
