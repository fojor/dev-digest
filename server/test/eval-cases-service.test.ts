import { describe, it, expect } from 'vitest';
import { groundFindings } from '@devdigest/reviewer-core';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import { EvalCasesService } from '../src/modules/eval/application/eval-cases.service.js';
import type {
  EvalCasesRepository,
  FindingSource,
  NewEvalCase,
} from '../src/modules/eval/domain/ports.js';
import type { EvalCase } from '../src/modules/eval/domain/types.js';
import {
  EvalCaseExists,
  EvalContradictoryExpectations,
  EvalDiffTooLarge,
  EvalFindingNotEligible,
  EvalInvalidExpectations,
} from '../src/modules/eval/domain/errors.js';

const fileDiff = (path: string, body = '+b') =>
  `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1,3 +1,4 @@\n a\n${body}\n c\n d\n`;

const baseSource = (over: Partial<FindingSource> = {}): FindingSource => ({
  findingId: 'f1',
  reviewId: 'r1',
  agentId: 'a1',
  skillId: 'sk1',
  decision: 'accepted',
  decidedAt: new Date(1),
  file: 'src/a.ts',
  startLine: 2,
  endLine: 3,
  title: 'Null deref in A!',
  severity: 'CRITICAL',
  category: 'bug',
  rationale: 'r',
  evidenceFiles: [],
  pr: { repo: 'o/n', number: 7, title: 'PR', body: 'body', base: 'main', headSha: 'abc' },
  diff: fileDiff('src/a.ts') + fileDiff('src/other.ts'),
  ...over,
});

function setup(source: FindingSource | undefined = baseSource()) {
  const store = new Map<string, EvalCase>();
  const inserts: NewEvalCase[] = [];
  let current = source;
  const cases: EvalCasesRepository = {
    async create(input) {
      if (input.sourceFindingId) {
        const dup = [...store.values()].find((c) => c.sourceFindingId === input.sourceFindingId);
        if (dup) return { conflict: dup.id };
      }
      inserts.push(input);
      const c: EvalCase = {
        id: `c${store.size + 1}`,
        workspaceId: input.workspaceId,
        owner: input.owner,
        name: input.name,
        status: input.status,
        input: input.input,
        expectations: input.expectations,
        notes: input.notes,
        sourceFindingId: input.sourceFindingId,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      };
      store.set(c.id, c);
      return { case: c };
    },
    async getById(_ws, id) {
      return store.get(id);
    },
    async listByOwner() {
      return [...store.values()];
    },
    async update(_ws, id, patch) {
      const c = store.get(id);
      if (!c) return undefined;
      const next = { ...c, ...patch };
      store.set(id, next);
      return next;
    },
    async delete(_ws, id) {
      return store.delete(id);
    },
    async linksForFindings() {
      return [];
    },
    async lastResults() {
      return new Map();
    },
    async ownersWithCases() {
      return [];
    },
  };
  const service = new EvalCasesService({
    cases,
    findings: { load: async () => current },
    agents: { get: async (_ws, id) => (id === 'a1' ? ({ id: 'a1', name: 'Agent' } as never) : undefined) },
    skills: { get: async (_ws, id) => (id === 'sk1' ? { id: 'sk1', name: 'Skill', version: 1, body: 'b' } : undefined) },
    parseDiff: parseUnifiedDiff,
    ground: groundFindings,
    clock: { now: () => new Date(0) },
  });
  return { service, store, inserts, setSource: (s: FindingSource) => (current = s) };
}

const exp = (over = {}) => ({
  kind: 'must_find' as const,
  file: 'src/a.ts',
  startLine: 2,
  endLine: 3,
  ...over,
});

async function validBody(service: EvalCasesService) {
  const draft = await service.draftFromFinding('w', 'f1');
  return {
    owner: draft.owner,
    name: draft.name,
    input: draft.input,
    expectations: draft.expectations,
    sourceFindingId: draft.sourceFindingId,
  };
}

describe('EvalCasesService.draftFromFinding', () => {
  it('AC-3: persists nothing', async () => {
    const { service, inserts, store } = setup();
    const draft = await service.draftFromFinding('w', 'f1');
    expect(inserts).toHaveLength(0);
    expect(store.size).toBe(0);
    expect(draft.name).toBe('null-deref-in-a');
    expect(draft.expectations[0]).toMatchObject({ kind: 'must_find', file: 'src/a.ts', startLine: 2, endLine: 3 });
  });

  it('AC-4: snapshot keeps only the finding file and survives later PR diff changes', async () => {
    const { service, setSource } = setup();
    const draft = await service.draftFromFinding('w', 'f1');
    expect(draft.input.files).toEqual(['src/a.ts']);
    expect(draft.input.diff).not.toContain('src/other.ts');
    const frozen = draft.input.diff;
    setSource(baseSource({ diff: fileDiff('src/a.ts', '+changed') }));
    expect(draft.input.diff).toBe(frozen);
  });

  it('AC-2: undecided or agent-less findings are not eligible', async () => {
    await expect(setup(baseSource({ decision: null })).service.draftFromFinding('w', 'f1')).rejects.toBeInstanceOf(
      EvalFindingNotEligible,
    );
    await expect(setup(baseSource({ agentId: null })).service.draftFromFinding('w', 'f1')).rejects.toBeInstanceOf(
      EvalFindingNotEligible,
    );
  });

  it('AC-5/AC-6: accepted -> confirmed must_find, dismissed -> draft must_not_flag', async () => {
    const dismissed = await setup(baseSource({ decision: 'dismissed' })).service.draftFromFinding('w', 'f1');
    expect(dismissed.status).toBe('draft');
    expect(dismissed.expectations[0]!.kind).toBe('must_not_flag');
    const accepted = await setup().service.draftFromFinding('w', 'f1');
    expect(accepted.status).toBe('confirmed');
  });

  it('AC-76: owner options include the attributed skill', async () => {
    const draft = await setup().service.draftFromFinding('w', 'f1');
    expect(draft.ownerOptions.map((o) => o.kind)).toEqual(['agent', 'skill']);
  });

  it('warns diff_unavailable when the file section is missing', async () => {
    const draft = await setup(baseSource({ diff: '' })).service.draftFromFinding('w', 'f1');
    expect(draft.warnings).toContain('diff_unavailable');
    expect(draft.input.files).toEqual([]);
  });
});

describe('EvalCasesService.create / update / delete', () => {
  it('AC-5: saves what was drafted; AC-6: must_not_flag-only defaults to draft when status omitted', async () => {
    const { service } = setup();
    const body = await validBody(service);
    const created = await service.create('w', { ...body, expectations: [exp({ kind: 'must_not_flag' })] });
    expect(created.status).toBe('draft');
  });

  it('AC-8: second create for the same finding -> EvalCaseExists with the case id', async () => {
    const { service } = setup();
    const body = await validBody(service);
    const first = await service.create('w', body);
    await expect(service.create('w', body)).rejects.toMatchObject({
      code: 'eval_case_exists',
      details: { case_id: first.id },
    });
    await expect(service.create('w', body)).rejects.toBeInstanceOf(EvalCaseExists);
  });

  it('AC-7: confirm turns a draft into confirmed', async () => {
    const { service } = setup();
    const body = await validBody(service);
    const c = await service.create('w', { ...body, status: 'draft' });
    expect((await service.confirm('w', c.id)).status).toBe('confirmed');
  });

  it('AC-11: file not in diff, range outside every hunk, start > end', async () => {
    const { service } = setup();
    const body = await validBody(service);
    await expect(
      service.create('w', { ...body, expectations: [exp({ file: 'src/zzz.ts' })] }),
    ).rejects.toBeInstanceOf(EvalInvalidExpectations);
    await expect(
      service.create('w', { ...body, expectations: [exp({ startLine: 50, endLine: 60 })] }),
    ).rejects.toBeInstanceOf(EvalInvalidExpectations);
    await expect(
      service.create('w', { ...body, expectations: [exp({ startLine: 3, endLine: 2 })] }),
    ).rejects.toBeInstanceOf(EvalInvalidExpectations);
  });

  it('AC-12: contradictory must_find / must_not_flag overlap', async () => {
    const { service } = setup();
    const body = await validBody(service);
    await expect(
      service.create('w', { ...body, expectations: [exp(), exp({ kind: 'must_not_flag' })] }),
    ).rejects.toBeInstanceOf(EvalContradictoryExpectations);
  });

  it('NFR size cap: diff over 200 KB -> EvalDiffTooLarge', async () => {
    const { service } = setup();
    const body = await validBody(service);
    const big = { ...body.input, diff: body.input.diff + 'x'.repeat(200 * 1024) };
    await expect(service.create('w', { ...body, input: big })).rejects.toBeInstanceOf(EvalDiffTooLarge);
  });

  it('AC-13: update never changes the input snapshot', async () => {
    const { service, store } = setup();
    const body = await validBody(service);
    const c = await service.create('w', body);
    const before = store.get(c.id)!.input;
    const updated = await service.update('w', c.id, {
      name: 'renamed',
      input: { diff: 'evil', files: [], meta: before.meta },
    } as never);
    expect(updated.name).toBe('renamed');
    expect(updated.input).toEqual(before);
  });

  it('AC-14: delete removes the case only', async () => {
    const { service, store } = setup();
    const c = await service.create('w', await validBody(service));
    await service.delete('w', c.id);
    expect(store.size).toBe(0);
    await expect(service.delete('w', c.id)).rejects.toMatchObject({ code: 'eval_case_not_found' });
  });
});
