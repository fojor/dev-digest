import { describe, it, expect } from 'vitest';
import { BriefService, type BriefServiceDeps } from '../src/modules/brief/application/brief.service.js';
import { BriefGenerationFailed } from '../src/modules/brief/domain/errors.js';
import type {
  BriefGenerator,
  BriefModelAccess,
  BriefRepository,
  ContextDocsSource,
  IntentFacts,
  LinkedIssueSource,
} from '../src/modules/brief/domain/ports.js';
import type {
  BriefAnswerEntity,
  BriefMessage,
  BriefRecord,
  BriefRunLogLine,
  GeneratorResult,
  PullInfo,
} from '../src/modules/brief/domain/types.js';

const PULL: PullInfo = {
  id: 'pr1',
  workspaceId: 'ws',
  repoId: 'r1',
  owner: 'o',
  name: 'n',
  number: 7,
  title: 'Add thing',
  body: 'SECRET-PR-TEXT body',
  headSha: 'abc1234',
};

const ANSWER: BriefAnswerEntity = {
  summary: 'Does it. Really.',
  risks: [
    { kind: 'k', title: 'real', explanation: 'e', severity: 'high', fileRefs: ['src/a.ts'] },
    { kind: 'k', title: 'ghost', explanation: 'e', severity: 'high', fileRefs: ['src/ghost.ts'] },
  ],
  reviewFocus: [{ file: 'src/a.ts', line: 3, reason: 'Look here. Then more.' }],
};

interface SetupOptions {
  pull?: PullInfo;
  generator?: BriefGenerator;
  timeoutMs?: number;
  initial?: BriefRecord;
  /** Model status port; default is a keyed openai / gpt-4.1. */
  model?: BriefModelAccess;
  intent?: IntentFacts;
  countTokens?: (t: string) => number;
  issues?: LinkedIssueSource;
  context?: ContextDocsSource;
  /** Lets a test hand one `repo.find` call (1-based) a stale snapshot behind a deferred. */
  findHook?: (callNo: number, current: BriefRecord | undefined) => Promise<BriefRecord | undefined>;
  keyConfigured?: boolean;
}

function setup(over: SetupOptions = {}) {
  let pull = over.pull ?? PULL;
  let record: BriefRecord | undefined = over.initial;
  let keyConfigured = over.keyConfigured ?? true;
  const saves: BriefRecord[] = [];
  const logs: BriefRunLogLine[] = [];
  const logErrors: string[] = [];
  const prompts: BriefMessage[][] = [];
  let calls = 0;
  let factReads = 0;
  let findNo = 0;
  const repo: BriefRepository = {
    findPull: async () => pull,
    find: async () => {
      const no = ++findNo;
      return over.findHook ? over.findHook(no, record) : record;
    },
    save: async (_id, r) => {
      record = r;
      saves.push(r);
    },
    changedRanges: async () => new Map([['src/a.ts', [{ start: 40, end: 45 }]]]),
  };
  const generator: BriefGenerator = over.generator ?? {
    generate: async (_ws, messages): Promise<GeneratorResult> => {
      calls++;
      prompts.push(messages);
      return { answer: ANSWER, provider: 'openai', model: 'gpt-4.1', tokensIn: 10, tokensOut: 5, costUsd: 0.01, requests: 1 };
    },
  };
  const deps: BriefServiceDeps = {
    repo,
    intent: over.intent
      ? {
          forPull: async (ws, id) => {
            factReads++;
            return over.intent!.forPull(ws, id);
          },
        }
      : {
          forPull: async () => {
            factReads++;
            return null;
          },
        },
    blast: { forPull: async () => { throw new Error('blast down'); } },
    diff: { forPull: async () => [{ path: 'src/a.ts', additions: 5, deletions: 1, role: 'core' }] },
    context: over.context ?? {
      enabledAgents: async () => [{ id: '2', name: 'Beta' }, { id: '1', name: 'alpha' }],
      docsForAgent: async ({ agentId }) =>
        agentId === '1'
          ? [{ path: 'docs/a.md', text: 'A' }, { path: 'docs/shared.md', text: 'S1' }]
          : [{ path: 'docs/shared.md', text: 'S2' }, { path: 'docs/b.md', text: 'B' }],
    },
    issues: over.issues ?? { firstLinked: async () => null },
    generator,
    model: over.model ?? {
      status: async () => ({ provider: 'openai', model: 'gpt-4.1', keyConfigured }),
    },
    countTokens: over.countTokens ?? ((t) => Math.ceil(t.length / 4)),
    answerSchemaJson: '{}',
    log: (l) => logs.push(l),
    logError: (event) => logErrors.push(event),
    ...(over.timeoutMs ? { timeoutMs: over.timeoutMs } : {}),
  };
  const service = new BriefService(deps);
  return {
    service,
    saves,
    logs,
    logErrors,
    prompts,
    calls: () => calls,
    factReads: () => factReads,
    setKey: (v: boolean) => {
      keyConfigured = v;
    },
    setHead: (sha: string) => {
      pull = { ...pull, headSha: sha };
    },
    record: () => record,
  };
}

describe('BriefService', () => {
  it('AC3/AC18/AC5: generate stores the brief; get returns it without a model call', async () => {
    const s = setup();
    const st = await s.service.generate('ws', 'pr1', 'user');
    expect(st.record?.brief?.provenance.headSha).toBe('abc1234');
    const got = await s.service.get('ws', 'pr1');
    expect(got.record?.brief?.summary).toBe('Does it. Really.');
    expect(s.calls()).toBe(1);
  });

  it('AC9/E1/E2: generates without intent and blast, listing them as missing', async () => {
    const s = setup();
    const st = await s.service.generate('ws', 'pr1', 'user');
    expect(st.record?.brief?.provenance.factsMissing).toEqual(expect.arrayContaining(['intent', 'blast_radius']));
  });

  it('AC13 + AC36 + AC23: removes the invented path, snaps the line, counts both', async () => {
    const s = setup();
    const st = await s.service.generate('ws', 'pr1', 'user');
    const b = st.record!.brief!;
    expect(b.risks.map((r) => r.title)).toEqual(['real']);
    expect(b.reviewFocus).toEqual([{ file: 'src/a.ts', line: 40, reason: 'Look here.' }]);
    expect(b.provenance.removedItems).toBe(1);
  });

  it('E29: ranges reach the prompt while they fit', async () => {
    const s = setup();
    await s.service.generate('ws', 'pr1', 'user');
    expect(s.prompts[0]![1]!.content).toContain('lines 40-45');
  });

  it('E29/AC36: a tiny budget cuts the ranges from the prompt but snapping still uses all ranges', async () => {
    // Only the rendered ranges are "over budget": the budget is a module constant.
    const s = setup({ countTokens: (t) => (t.includes('lines 40-45') ? 100_000 : Math.ceil(t.length / 4)) });
    const st = await s.service.generate('ws', 'pr1', 'user');
    const prompt = s.prompts[0]!.map((m) => m.content).join('\n');
    expect(prompt).not.toContain('lines 40-45');
    expect(prompt).toContain('src/a.ts');
    const b = st.record!.brief!;
    expect(b.provenance.factsShortened).toContain('changed_line_ranges');
    expect(b.provenance.factsShortened).not.toContain('changed_files');
    expect(b.reviewFocus[0]).toMatchObject({ file: 'src/a.ts', line: 40 });
  });

  it('E3/AC23: intent from an earlier commit is flagged; same head and null head are handled', async () => {
    const intent = (headSha: string | null): IntentFacts => ({
      forPull: async () => ({ summary: 'S', inScope: [], outOfScope: [], headSha, status: 'ok' }),
    });
    const old = await setup({ intent: intent('old0000') }).service.generate('ws', 'pr1', 'user');
    expect(old.record?.brief?.provenance.intentFromEarlierCommit).toBe(true);
    expect(old.record?.brief?.provenance.factsUsed).toContain('intent');
    const same = await setup({ intent: intent('abc1234') }).service.generate('ws', 'pr1', 'user');
    expect(same.record?.brief?.provenance.intentFromEarlierCommit).toBe(false);
    const nul = await setup({ intent: intent(null) }).service.generate('ws', 'pr1', 'user');
    expect(nul.record?.brief?.provenance.intentFromEarlierCommit).toBe(true);
  });

  it('E4/AC9/AC23: without description, issue and context the brief is stored and lists them as missing', async () => {
    const s = setup({
      pull: { ...PULL, body: '' },
      issues: { firstLinked: async () => null },
      context: { enabledAgents: async () => [], docsForAgent: async () => [] },
    });
    const st = await s.service.generate('ws', 'pr1', 'user');
    const p = st.record!.brief!.provenance;
    expect(p.factsMissing).toEqual(expect.arrayContaining(['pr_description', 'linked_issue', 'project_context']));
    for (const f of ['pr_description', 'linked_issue', 'project_context'] as const) {
      expect(p.factsUsed).not.toContain(f);
    }
  });

  it('AC33/NFR11: an auto POST holding a stale pre-save snapshot still starts no second run', async () => {
    const seed = setup();
    await seed.service.generate('ws', 'pr1', 'user');
    let releaseStale!: (r: BriefRecord | undefined) => void;
    const stale = new Promise<BriefRecord | undefined>((r) => (releaseStale = r));
    const old = seed.record();
    const s = setup({
      initial: old!,
      // find calls: 1 = call 1, 2 = call 2 (held with the pre-save snapshot).
      findHook: (n, current) => (n === 2 ? stale : Promise.resolve(current)),
    });
    s.setHead('headB00');
    const first = s.service.generate('ws', 'pr1', 'auto');
    const second = s.service.generate('ws', 'pr1', 'auto');
    await first;
    // Call 1 is done (in-flight entry gone); call 2 now wakes with the record from before its save.
    releaseStale(old);
    await second;
    expect(s.calls()).toBe(1);
  });

  it('AC37/AC41: get reports modelKeyConfigured and no auto eligibility without a key', async () => {
    const seed = setup();
    await seed.service.generate('ws', 'pr1', 'user');
    const s = setup({ initial: seed.record()!, keyConfigured: false });
    s.setHead('headB00');
    const st = await s.service.get('ws', 'pr1');
    expect(st.modelKeyConfigured).toBe(false);
    expect(st.autoEligible).toBe(false);
    s.setKey(true);
    const keyed = await s.service.get('ws', 'pr1');
    expect(keyed.modelKeyConfigured).toBe(true);
    expect(keyed.autoEligible).toBe(true);
  });

  it('AC41/C4: a throwing key-status read fails closed and is logged once', async () => {
    const s = setup({ model: { status: async () => { throw new Error('settings down'); } } });
    const st = await s.service.get('ws', 'pr1');
    expect(st.modelKeyConfigured).toBe(false);
    expect(st.autoEligible).toBe(false);
    expect(s.logErrors).toEqual(['brief.model_status.failed']);
  });

  it('AC38/E34/AC39: auto without a key writes and logs nothing; with the key it runs once', async () => {
    const seed = setup();
    await seed.service.generate('ws', 'pr1', 'user');
    const old = seed.record()!;
    const s = setup({ initial: old, keyConfigured: false });
    s.setHead('headB00');
    const st = await s.service.generate('ws', 'pr1', 'auto');
    expect(s.calls()).toBe(0);
    expect(s.saves).toEqual([]);
    expect(s.logs).toEqual([]);
    expect(st.record).toEqual(old);
    s.setKey(true);
    expect((await s.service.get('ws', 'pr1')).autoEligible).toBe(true);
    await s.service.generate('ws', 'pr1', 'auto');
    expect(s.calls()).toBe(1);
  });

  it('E31/NFR12/AC22: user generate without a key fails at once, keeps the brief, requests 0', async () => {
    const seed = setup();
    await seed.service.generate('ws', 'pr1', 'user');
    const old = seed.record()!;
    const s = setup({ initial: old, keyConfigured: false });
    const st = await s.service.generate('ws', 'pr1', 'user');
    expect(s.calls()).toBe(0);
    expect(s.factReads()).toBe(0);
    expect(st.record?.brief).toEqual(old.brief);
    expect(st.record?.lastFailure?.reason).toBe('no_api_key');
    expect(s.logs).toHaveLength(1);
    expect(s.logs[0]).toMatchObject({
      outcome: 'failed',
      reason: 'no_api_key',
      requests: 0,
      provider: 'openai',
      model: 'gpt-4.1',
    });
  });

  it('AC40/E35: no record and no key stores the failure; a later success clears it', async () => {
    const s = setup({ keyConfigured: false });
    await s.service.generate('ws', 'pr1', 'user');
    expect(s.record()).toMatchObject({ brief: null, lastFailure: { reason: 'no_api_key' } });
    s.setKey(true);
    const st = await s.service.generate('ws', 'pr1', 'user');
    expect(st.record?.brief).not.toBeNull();
    expect(st.record?.lastFailure).toBeNull();
  });

  it('E38: a pre-existing auto no_api_key failure stays and blocks another auto run', async () => {
    const seed = setup();
    await seed.service.generate('ws', 'pr1', 'user');
    const lastFailure = { headSha: 'headB00', trigger: 'auto' as const, reason: 'no_api_key' as const, at: 'x' };
    const rec: BriefRecord = { ...seed.record()!, autoAttemptedSha: 'headB00', lastFailure };
    const s = setup({ initial: rec });
    s.setHead('headB00');
    const st = await s.service.get('ws', 'pr1');
    expect(st.autoEligible).toBe(false);
    await s.service.generate('ws', 'pr1', 'auto');
    expect(s.calls()).toBe(0);
    expect((await s.service.get('ws', 'pr1')).record?.lastFailure).toEqual(lastFailure);
  });

  it('E36: a keyed provider that fails is a provider_error (only key presence is checked)', async () => {
    const s = setup({ generator: { generate: async () => { throw new BriefGenerationFailed('provider_error'); } } });
    const st = await s.service.generate('ws', 'pr1', 'user');
    expect(st.record?.lastFailure?.reason).toBe('provider_error');
  });

  it('AC6: overlapping doc path appears once, agent order by name', async () => {
    const s = setup();
    await s.service.generate('ws', 'pr1', 'user');
    const user = s.prompts[0]![1]!.content;
    expect(user.match(/docs\/shared\.md/g)).toHaveLength(1);
    expect(user).toContain('S1');
    expect(user).not.toContain('S2');
  });

  it('AC14/E17: invalid_answer stores no content, keeps the previous brief and records the failure', async () => {
    const ok = setup();
    await ok.service.generate('ws', 'pr1', 'user');
    const prev = ok.record()!;
    const s = setup({
      initial: prev,
      generator: { generate: async () => { throw new BriefGenerationFailed('invalid_answer'); } },
    });
    const st = await s.service.generate('ws', 'pr1', 'user');
    expect(st.record?.brief).toEqual(prev.brief);
    expect(st.record?.lastFailure?.reason).toBe('invalid_answer');
    expect(s.logs[0]).toMatchObject({ outcome: 'failed', requests: 2, tokensIn: null });
  });

  it('AC40/NFR12/E35: first generation fails with no stored brief -> lastFailure set, no content, requests 0; success clears it', async () => {
    let fail = true;
    const s = setup({
      generator: {
        generate: async () => {
          if (fail) throw new BriefGenerationFailed('no_api_key');
          return { answer: ANSWER, provider: 'p', model: 'm', tokensIn: 1, tokensOut: 1, costUsd: null, requests: 1 };
        },
      },
    });
    const st = await s.service.generate('ws', 'pr1', 'user');
    expect(st.record?.brief).toBeNull();
    expect(st.record?.lastFailure).toMatchObject({ reason: 'no_api_key', trigger: 'user' });
    expect((await s.service.get('ws', 'pr1')).record?.lastFailure?.reason).toBe('no_api_key');
    expect(s.logs[0]).toMatchObject({ outcome: 'failed', reason: 'no_api_key', requests: 0 });
    fail = false;
    const ok = await s.service.generate('ws', 'pr1', 'user');
    expect(ok.record?.brief).not.toBeNull();
    expect(ok.record?.lastFailure).toBeNull();
  });

  it('AC22/NFR2: a hung model call fails with timeout and keeps the old brief', async () => {
    const ok = setup();
    await ok.service.generate('ws', 'pr1', 'user');
    const s = setup({
      initial: ok.record()!,
      timeoutMs: 20,
      generator: { generate: () => new Promise<GeneratorResult>(() => undefined) },
    });
    const st = await s.service.generate('ws', 'pr1', 'user');
    expect(st.record?.lastFailure?.reason).toBe('timeout');
    expect(st.record?.brief).toEqual(ok.record()!.brief);
  });

  it('AC19: regenerate replaces the brief', async () => {
    const s = setup();
    await s.service.generate('ws', 'pr1', 'user');
    s.setHead('def5678');
    const st = await s.service.generate('ws', 'pr1', 'user');
    expect(st.record?.brief?.provenance.headSha).toBe('def5678');
    expect(s.calls()).toBe(2);
  });

  it('E26/E20: auto without a stored brief makes no call', async () => {
    const s = setup();
    const st = await s.service.generate('ws', 'pr1', 'auto');
    expect(s.calls()).toBe(0);
    expect(st.record).toBeNull();
  });

  it('AC20/AC33/NFR11/E24: auto runs once per head, even after a failure; a new head runs again', async () => {
    const seed = setup();
    await seed.service.generate('ws', 'pr1', 'user');
    let entered = 0;
    let record: BriefRecord | undefined;
    let failing = true;
    const s = setup({
      initial: seed.record()!,
      generator: {
        generate: async () => {
          entered++;
          if (failing) throw new BriefGenerationFailed('provider_error');
          return { answer: ANSWER, provider: 'p', model: 'm', tokensIn: 1, tokensOut: 1, costUsd: null, requests: 1 };
        },
      },
    });
    s.setHead('headB00');
    const first = await s.service.generate('ws', 'pr1', 'auto');
    expect(entered).toBe(1);
    expect(first.record?.autoAttemptedSha).toBe('headB00');
    expect(first.record?.lastFailure?.trigger).toBe('auto');
    // autoAttemptedSha was saved before the generator was entered.
    expect(s.saves[0]?.autoAttemptedSha).toBe('headB00');
    await s.service.generate('ws', 'pr1', 'auto');
    expect(entered).toBe(1);
    failing = false;
    s.setHead('headC00');
    await s.service.generate('ws', 'pr1', 'auto');
    expect(entered).toBe(2);
    record = s.record();
    expect(record?.brief?.provenance.trigger).toBe('auto');
  });

  it('AC31/E14/E25: user + auto while the model call is held share one generation', async () => {
    const seed = setup();
    await seed.service.generate('ws', 'pr1', 'user');
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let enteredResolve!: () => void;
    const entered = new Promise<void>((r) => (enteredResolve = r));
    let count = 0;
    const s = setup({
      initial: seed.record()!,
      generator: {
        generate: async () => {
          count++;
          enteredResolve();
          await gate;
          return { answer: ANSWER, provider: 'p', model: 'm', tokensIn: 1, tokensOut: 1, costUsd: null, requests: 1 };
        },
      },
    });
    s.setHead('headB00');
    const a = s.service.generate('ws', 'pr1', 'user');
    await entered;
    const during = await s.service.get('ws', 'pr1');
    expect(during.generating).toEqual({ trigger: 'user', headSha: 'headB00' });
    const b = s.service.generate('ws', 'pr1', 'auto');
    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect(count).toBe(1);
    expect(ra.record).toEqual(rb.record);
  });

  it('E15: the run completes and is stored even if the caller ignores its promise', async () => {
    const s = setup();
    void s.service.generate('ws', 'pr1', 'user');
    await new Promise((r) => setTimeout(r, 20));
    expect(s.record()?.brief).not.toBeNull();
  });

  it('NFR7/NFR8: one log line without PR text; tokens null on failure', async () => {
    const s = setup();
    await s.service.generate('ws', 'pr1', 'user');
    expect(s.logs).toHaveLength(1);
    expect(JSON.stringify(s.logs[0])).not.toContain('SECRET-PR-TEXT');
    expect(s.logs[0]).toMatchObject({ requests: 1, tokensIn: 10, outcome: 'ok' });
    expect(s.logs[0]!.factsMissing).toContain('intent');
  });
});
