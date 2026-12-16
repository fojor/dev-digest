import { describe, expect, it } from 'vitest';
import type { RunTrace } from '@devdigest/shared';
import { ReviewRunExecutor } from '../src/modules/reviews/application/run-executor.js';
import type { AgentRunCompletion, PullRequest, ReviewAgent } from '../src/modules/reviews/domain/types.js';
import type { ReviewRunDeps } from '../src/modules/reviews/domain/ports.js';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import { MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { RunBus } from '../src/platform/sse.js';
import { RunLogger } from '../src/platform/run-logger.js';

const REVIEW = { verdict: 'approve', summary: 'fine', score: 95, findings: [] };

const pull: PullRequest = {
  id: 'p1',
  workspaceId: 'w1',
  repoId: 'r1',
  number: 7,
  title: 'T',
  author: 'me',
  base: 'main',
  headSha: 'abc',
  body: null,
};

function agent(name: string): ReviewAgent {
  return {
    id: `id-${name}`,
    name,
    provider: 'openai',
    model: 'gpt-4.1',
    systemPrompt: `PROMPT-${name}`,
    strategy: 'single-pass',
    ciFailOn: 'CRITICAL',
    repoIntel: false,
    version: 1,
  } as unknown as ReviewAgent;
}

/** LLM whose calls park on a gate; a marker in the request picks a rejection. */
class GatedLLM extends MockLLMProvider {
  entered: string[] = [];
  private release!: () => void;
  readonly gate = new Promise<void>((r) => (this.release = r));
  private waiters: { n: number; resolve: () => void }[] = [];
  failOn: string | null = null;

  constructor() {
    super('openai', { structured: REVIEW });
  }

  /** Resolves once `n` calls are inside the LLM (no sleeping). */
  whenEntered(n: number): Promise<void> {
    if (this.entered.length >= n) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push({ n, resolve }));
  }
  open(): void {
    this.release();
  }

  override async completeStructured<T>(req: Parameters<MockLLMProvider['completeStructured']>[0] & { schema: never }) {
    const who = JSON.stringify(req).match(/PROMPT-(\w+)/)?.[1] ?? '?';
    this.entered.push(who);
    for (const w of this.waiters) if (this.entered.length >= w.n) w.resolve();
    await this.gate;
    if (this.failOn === who) throw new Error(`boom ${who}`);
    return super.completeStructured<T>(req as never);
  }
}

function setup(llm: GatedLLM, opts: { failDiff?: boolean; emptyDiff?: boolean } = {}) {
  const completions = new Map<string, AgentRunCompletion>();
  const traces = new Map<string, RunTrace>();
  const multiDone: string[] = [];
  const runBus = new RunBus();
  const git = new MockGitClient({ diff: 'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,2 +1,3 @@\n x\n+y\n z' });
  if (opts.failDiff || opts.emptyDiff) git.diff = async () => ({ raw: '', files: [] }) as never;
  let diffCalls = 0;
  const origDiff = git.diff.bind(git);
  git.diff = (async (...args: Parameters<typeof origDiff>) => {
    diffCalls += 1;
    return origDiff(...args);
  }) as typeof git.diff;
  let intentCalls = 0;

  const deps: ReviewRunDeps = {
    repo: {
      getPrFiles: async () => [],
      insertReview: async (v: Record<string, unknown>) => ({ id: `rev-${v.runId}`, ...v, createdAt: new Date() }),
      insertFindings: async () => [],
      recordRunSkills: async () => undefined,
      markReviewed: async () => undefined,
      completeAgentRun: async (runId: string, v: AgentRunCompletion) => void completions.set(runId, v),
      saveRunTrace: async (runId: string, t: RunTrace) => void traces.set(runId, t),
      completeMultiAgentRun: async (id: string) => void multiDone.push(id),
    } as never,
    runBus,
    openRunLog: (runIds, logger, ctx) => new RunLogger(runBus, runIds, logger, ctx),
    // loadDiff falls back to parseDiff(pr_files) when git.diff has no files, so a
    // throwing parser plus an empty diff makes the shared pre-work fail.
    parseDiff: opts.failDiff
      ? () => {
          throw new Error('cannot parse');
        }
      : parseUnifiedDiff,
    llmFor: async () => llm,
    repoIntel: {} as never,
    git,
    skills: { listEnabledForAgent: async () => [] },
    countTokens: (s) => s.length,
    intent: {
      forReview: async () => {
        intentCalls += 1;
        return null;
      },
    },
  };
  return {
    executor: new ReviewRunExecutor(deps),
    completions,
    traces,
    multiDone,
    runBus,
    stats: () => ({ diffCalls, intentCalls }),
  };
}

const repoCoords = { owner: 'o', name: 'n' };

describe('ReviewRunExecutor — parallel execution', () => {
  it('AC15/AC13/AC14/AC19: all agents enter the LLM before any is released; diff once; traces stay separate', async () => {
    const llm = new GatedLLM();
    const s = setup(llm);
    const jobs = ['A', 'B', 'C'].map((n) => ({ agent: agent(n), runId: `run-${n}` }));

    const done = s.executor.executeRuns('w1', pull, repoCoords, jobs, undefined, { multiAgentRunId: 'm1' });
    await llm.whenEntered(3); // would hang if the agents ran one after another
    expect(s.completions.size).toBe(0);
    llm.open();
    await done;

    expect([...s.completions.values()].map((c) => c.status)).toEqual(['done', 'done', 'done']);
    expect(s.stats()).toEqual({ diffCalls: 1, intentCalls: 1 });
    expect(llm.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(3); // NFR3: one call per agent
    expect(s.multiDone).toEqual(['m1']);

    for (const n of ['A', 'B', 'C']) {
      const log = JSON.stringify(s.traces.get(`run-${n}`)!.log);
      expect(log).toContain(`Starting review with agent \\"${n}\\"`);
      for (const other of ['A', 'B', 'C'].filter((x) => x !== n)) {
        expect(log).not.toContain(`Starting review with agent \\"${other}\\"`);
      }
    }
  });

  it('AC14/E5: one failing agent does not stop the others', async () => {
    const llm = new GatedLLM();
    llm.failOn = 'B';
    const s = setup(llm);
    const jobs = ['A', 'B', 'C'].map((n) => ({ agent: agent(n), runId: `run-${n}` }));
    const done = s.executor.executeRuns('w1', pull, repoCoords, jobs, undefined, { multiAgentRunId: 'm1' });
    await llm.whenEntered(3);
    llm.open();
    await done;

    expect(s.completions.get('run-A')!.status).toBe('done');
    expect(s.completions.get('run-C')!.status).toBe('done');
    expect(s.completions.get('run-B')!.status).toBe('failed');
    expect(s.completions.get('run-B')!.error).toContain('boom B');
    expect(s.multiDone).toEqual(['m1']);
  });

  it('E8: cancelling one run leaves the others done', async () => {
    const llm = new GatedLLM();
    const s = setup(llm);
    const jobs = ['A', 'B'].map((n) => ({ agent: agent(n), runId: `run-${n}` }));
    // The engine checks cancellation at its checkpoints (before each LLM call).
    s.runBus.cancel('run-B');
    const done = s.executor.executeRuns('w1', pull, repoCoords, jobs);
    await llm.whenEntered(1);
    llm.open();
    await done;

    expect(s.completions.get('run-A')!.status).toBe('done');
    expect(s.completions.get('run-B')!.status).toBe('cancelled');
  });

  it('E4: a diff failure fails every run with the same reason and still completes the multi-agent run', async () => {
    const llm = new GatedLLM();
    const s = setup(llm, { failDiff: true });
    const jobs = ['A', 'B'].map((n) => ({ agent: agent(n), runId: `run-${n}` }));
    await s.executor.executeRuns('w1', pull, repoCoords, jobs, undefined, { multiAgentRunId: 'm9' });

    const errors = [...s.completions.values()].map((c) => c.error);
    expect(errors[0]).toContain('Failed to load PR diff');
    expect(new Set(errors).size).toBe(1);
    expect([...s.completions.values()].every((c) => c.status === 'failed')).toBe(true);
    expect(s.multiDone).toEqual(['m9']);
    expect(llm.entered).toEqual([]);
  });

  it('E4: an empty diff (no head commit in the clone, no stored file patches) fails every run instead of reviewing nothing', async () => {
    const llm = new GatedLLM();
    llm.open(); // a regression should fail on the assertions below, not hang on the gate
    const s = setup(llm, { emptyDiff: true }); // git has no files and pr_files is empty
    const jobs = ['A', 'B'].map((n) => ({ agent: agent(n), runId: `run-${n}` }));
    await s.executor.executeRuns('w1', pull, repoCoords, jobs, undefined, { multiAgentRunId: 'm10' });

    const completions = [...s.completions.values()];
    expect(completions.map((c) => c.status)).toEqual(['failed', 'failed']);
    expect(completions[0].error).toContain('PR diff is empty');
    expect(new Set(completions.map((c) => c.error)).size).toBe(1);
    expect(s.multiDone).toEqual(['m10']);
    expect(llm.entered).toEqual([]); // no model call on an empty diff
    expect(JSON.stringify(s.traces.get('run-A')!.log)).toContain('PR diff is empty');
  });
});
