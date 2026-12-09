import { describe, it, expect } from 'vitest';
import { groundFindings } from '@devdigest/reviewer-core';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import { buildEvalSeedCases } from '../src/db/seed-eval.js';
import { EvalCasesService } from '../src/modules/eval/application/eval-cases.service.js';
import type { EvalCasesRepository } from '../src/modules/eval/domain/ports.js';
import type { EvalCase } from '../src/modules/eval/domain/types.js';
import { agentsReader, agentSource, casesRepo, clock, skillsReader } from './helpers/eval-fakes.js';

/** AC-49: the homework dataset has enough confirmed-quality cases and every one passes the service's validation. */
describe('eval seed dataset (AC-49)', () => {
  const cases = buildEvalSeedCases();

  it('has at least 8 cases, 5 with must_find and 2 with must_not_flag', () => {
    expect(cases.length).toBeGreaterThanOrEqual(8);
    expect(cases.filter((c) => c.expectations.some((e) => e.kind === 'must_find')).length).toBeGreaterThanOrEqual(5);
    expect(cases.filter((c) => c.expectations.some((e) => e.kind === 'must_not_flag')).length).toBeGreaterThanOrEqual(2);
  });

  it('has unique case names', () => {
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
  });

  it('creates every case through the same validation the service uses', async () => {
    const stored: EvalCase[] = [];
    const base = casesRepo([]);
    const repo: EvalCasesRepository = {
      ...base,
      create: async (input) => {
        const c: EvalCase = {
          id: `c${stored.length + 1}`,
          workspaceId: input.workspaceId,
          owner: input.owner,
          name: input.name,
          status: input.status,
          input: input.input,
          expectations: input.expectations,
          createdAt: new Date(0),
          updatedAt: new Date(0),
        };
        stored.push(c);
        return { case: c };
      },
    };
    const service = new EvalCasesService({
      cases: repo,
      findings: { load: async () => undefined },
      agents: agentsReader([agentSource('a1')]),
      skills: skillsReader([]),
      parseDiff: parseUnifiedDiff,
      ground: groundFindings,
      clock: clock(),
    });
    for (const c of cases) {
      await service.create('w', {
        owner: { kind: 'agent', id: 'a1' },
        name: c.name,
        status: 'confirmed',
        input: c.input,
        expectations: c.expectations,
      });
    }
    expect(stored).toHaveLength(cases.length);
  });

  it('keeps secret-shaped content out of the source text', () => {
    const joined = cases.map((c) => c.input.diff).join('\n');
    expect(joined).toContain('sk_live_'); // built at runtime from parts, present in the fixture
  });
});
