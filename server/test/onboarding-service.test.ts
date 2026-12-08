import { describe, it, expect, vi } from 'vitest';
import { InProcessIndexEvents } from '../src/platform/index-events.js';
import { registerIndexJobHandlers } from '../src/modules/repo-intel/indexing.js';
import { INDEX_JOB_KIND } from '../src/modules/_shared/job-kinds.js';
import type { IndexResult, IndexState } from '../src/modules/repo-intel/types.js';
import { OnboardingService } from '../src/modules/onboarding/application/onboarding.service.js';
import { GenerationFailed } from '../src/modules/onboarding/domain/errors.js';
import { buildRepoTree } from '../src/modules/onboarding/domain/paths.js';
import type { OnboardingRepository } from '../src/modules/onboarding/domain/ports.js';
import type {
  FailureReason,
  GenerationLogLine,
  GenerationRecord,
  GenerationTrigger,
  IndexSnapshot,
  RepoFacts,
  Tour,
  TourRepo,
} from '../src/modules/onboarding/domain/types.js';

const WS = 'ws-1';
const SHA = 'a'.repeat(40);
const repoRow: TourRepo = { id: 'r1', workspaceId: WS, owner: 'o', name: 'r', fullName: 'o/r', cloned: true };

class FakeRepo implements OnboardingRepository {
  tour: Tour | null = null;
  gen: GenerationRecord | null = null;
  busy = false;
  /** An in-flight job that makes the repo busy unless the caller excludes it by id. */
  busyJobId: string | null = null;
  repoRow: TourRepo | null = repoRow;
  async findRepo(ws: string, id: string) {
    return this.repoRow && this.repoRow.workspaceId === ws && this.repoRow.id === id ? this.repoRow : null;
  }
  async findRepoById(id: string) {
    return this.repoRow && this.repoRow.id === id ? this.repoRow : null;
  }
  async isRepoBusy(_id: string, _since: Date, excludeJobId?: string) {
    return this.busy || (this.busyJobId !== null && this.busyJobId !== excludeJobId);
  }
  async getTour() {
    return this.tour;
  }
  async getGeneration() {
    return this.gen;
  }
  async claimGeneration(_id: string, trigger: GenerationTrigger, startedAt: Date) {
    if (this.gen?.status === 'running') return false;
    this.gen = { status: 'running', trigger, startedAt, finishedAt: null, failureReason: null };
    return true;
  }
  private isCurrent(startedAt: Date) {
    return this.gen?.status === 'running' && this.gen.startedAt.getTime() === startedAt.getTime();
  }
  async completeGeneration(_id: string, startedAt: Date, tour: Tour) {
    if (!this.isCurrent(startedAt)) return false;
    this.tour = tour;
    this.gen = { ...this.gen!, status: 'succeeded', finishedAt: new Date() };
    return true;
  }
  async failGeneration(_id: string, startedAt: Date, reason: FailureReason) {
    if (!this.isCurrent(startedAt)) return false;
    this.gen = { ...this.gen!, status: 'failed', failureReason: reason, finishedAt: new Date() };
    return true;
  }
  async failAllRunning(reason: FailureReason) {
    if (this.gen?.status !== 'running') return 0;
    this.gen = { ...this.gen, status: 'failed', failureReason: reason };
    return 1;
  }
}

const GOOD_DRAFT = {
  architecture: { paragraphs: ['Entry in `src/index.ts`.'] },
  critical_paths: ['src/index.ts', 'src/a.ts', 'src/b.ts'].map((path) => ({ path, reason: 'core' })),
  run_locally: [{ command: 'npm run dev', source: 'README.md' }],
  reading_path: ['src/index.ts', 'src/a.ts', 'src/b.ts'].map((path) => ({ path, reason: 'read' })),
};

function facts(): RepoFacts {
  return {
    repoFullName: 'o/r',
    sha: SHA,
    tree: buildRepoTree(['README.md', 'src/index.ts', 'src/a.ts', 'src/b.ts']),
    listing: [],
    ranked: [],
    chains: [],
    repoMap: '',
    files: [{ path: 'README.md', kind: 'readme', content: 'Run npm run dev' }],
  };
}

function setup(over: { hasKey?: boolean; index?: Partial<IndexSnapshot>; timeoutMs?: number; draft?: unknown } = {}) {
  const repo = new FakeRepo();
  const logs: GenerationLogLine[] = [];
  const errors: string[] = [];
  const calls = { facts: 0, model: 0, resolve: [] as string[] };
  let gate: Promise<void> | null = null;
  let entered!: () => void;
  const enteredP = new Promise<void>((r) => (entered = r));
  let behaviour: (() => Promise<{ model: string; draft: unknown }>) | null = null;
  const index: IndexSnapshot = { status: 'full', degraded: false, sha: SHA, filesIndexed: 4, partial: false, ...over.index };
  const service = new OnboardingService({
    repo,
    index: { state: async () => index },
    models: {
      resolve: async (ws) => {
        calls.resolve.push(ws);
        return { provider: 'openrouter', model: 'm' };
      },
      hasKey: async () => over.hasKey ?? true,
    },
    facts: {
      gather: async () => {
        calls.facts++;
        return facts();
      },
    },
    model: {
      generate: async () => {
        calls.model++;
        entered();
        if (gate) await gate;
        if (behaviour) return behaviour();
        return { model: 'm', draft: over.draft ?? GOOD_DRAFT };
      },
    },
    log: (l) => logs.push(l),
    logError: (e) => errors.push(e),
    timeoutMs: over.timeoutMs,
  });
  return {
    service,
    repo,
    logs,
    errors,
    calls,
    entered: enteredP,
    block: () => {
      let release!: () => void;
      gate = new Promise<void>((r) => (release = r));
      return release;
    },
    setBehaviour: (b: () => Promise<{ model: string; draft: unknown }>) => (behaviour = b),
  };
}

describe('OnboardingService.startManual', () => {
  it('AC3: saves a tour with 4 ok sections and the index facts', async () => {
    const t = setup();
    await t.service.startManual(WS, 'r1');
    await t.service.settled();
    const tour = t.repo.tour!;
    expect(tour.commitSha).toBe(SHA);
    expect(tour.filesIndexed).toBe(4);
    expect(tour.indexPartial).toBe(false);
    for (const s of [tour.architecture, tour.criticalPaths, tour.runLocally, tour.readingPath]) {
      expect(s.status).toBe('ok');
    }
    const view = await t.service.view(WS, 'r1');
    expect(view.generation.status).toBe('idle');
    expect(view.tour).not.toBeNull();
  });

  it('AC4/E9: a second start while running is refused and view keeps the saved tour', async () => {
    const t = setup();
    await t.service.startManual(WS, 'r1');
    await t.service.settled();
    const release = t.block();
    const second = await t.service.startManual(WS, 'r1');
    expect(second.generation.status).toBe('running');
    await t.entered;
    await expect(t.service.startManual(WS, 'r1')).rejects.toMatchObject({ code: 'onboarding_in_progress' });
    const view = await t.service.view(WS, 'r1');
    expect(view.generation.status).toBe('running');
    expect(view.tour).not.toBeNull();
    release();
    await t.service.settled();
  });

  it('AC22/AC23/AC27: readiness errors, no claim made', async () => {
    const notReady = setup();
    notReady.repo.busy = true;
    await expect(notReady.service.startManual(WS, 'r1')).rejects.toMatchObject({ code: 'onboarding_repo_not_ready' });
    expect(notReady.repo.gen).toBeNull();

    const empty = setup({ index: { filesIndexed: 0 } });
    await expect(empty.service.startManual(WS, 'r1')).rejects.toMatchObject({ code: 'onboarding_nothing_to_tour' });

    const noKey = setup({ hasKey: false });
    await expect(noKey.service.startManual(WS, 'r1')).rejects.toMatchObject({
      code: 'onboarding_no_api_key',
      details: { provider: 'openrouter' },
    });
    expect(noKey.repo.gen).toBeNull();
  });

  it('404 for a repo of another workspace', async () => {
    const t = setup();
    await expect(t.service.startManual('other-ws', 'r1')).rejects.toMatchObject({ code: 'repo_not_found' });
    await expect(t.service.view('other-ws', 'r1')).rejects.toMatchObject({ code: 'repo_not_found' });
  });
});

describe('OnboardingService.startAutomatic', () => {
  it('AC26: starts once for an eligible repo; a second event does nothing', async () => {
    const t = setup();
    await t.service.startAutomatic('r1');
    expect(t.calls.model).toBe(1);
    expect(t.repo.gen?.trigger).toBe('auto');
    await t.service.startAutomatic('r1');
    expect(t.calls.model).toBe(1);
    expect(t.logs.at(-1)).toMatchObject({ outcome: 'skipped', reason: 'has_tour' });
  });

  it('AC26: the in-flight index job that emitted the event is not busy; other jobs still are', async () => {
    const t = setup();
    t.repo.busyJobId = 'job-1';
    await t.service.startAutomatic('r1', 'job-1');
    expect(t.calls.model).toBe(1);
    expect(t.repo.gen?.trigger).toBe('auto');
    const other = setup();
    other.repo.busyJobId = 'job-2';
    await other.service.startAutomatic('r1', 'job-1');
    expect(other.calls.model).toBe(0);
    expect(other.logs.at(-1)).toMatchObject({ outcome: 'skipped', reason: 'not_ready' });
    // Without the emitting id the in-flight job counts as busy (manual-path semantics, AC22).
    const manual = setup();
    manual.repo.busyJobId = 'job-1';
    await manual.service.startAutomatic('r1');
    expect(manual.calls.model).toBe(0);
  });

  it('AC26: real index-job wrapper + event bus start the auto run while the index job is still running', async () => {
    const t = setup();
    t.repo.busyJobId = 'job-7'; // JobRunner marks the job done only after the handler returns
    const bus = new InProcessIndexEvents(() => {});
    bus.onFirstIndexCompleted((e) => t.service.startAutomatic(e.repoId, e.jobId));
    let after: IndexState | null = null;
    const handlers = new Map<string, (p: unknown, ctx: { jobId: string }) => Promise<void>>();
    const run = async () => {
      after = {
        repoId: 'r1', status: 'full', filesIndexed: 4, filesSkipped: 0, durationMs: 1,
        lastIndexedSha: SHA, indexerVersion: 1, updatedAt: new Date(),
      };
      return {} as IndexResult;
    };
    registerIndexJobHandlers(
      { register: (k, h) => void handlers.set(k, h) },
      { indexRepo: run, refreshIndex: run, resyncRepo: run },
      { state: async () => after, emit: (e) => bus.emitFirstIndexCompleted(e) },
    );
    await handlers.get(INDEX_JOB_KIND)!({ repoId: 'r1' }, { jobId: 'job-7' });
    await vi.waitFor(() => expect(t.calls.model).toBe(1));
    expect(t.repo.gen?.trigger).toBe('auto');
  });

  it('E20/E3: skips with no key or no source files', async () => {
    const noKey = setup({ hasKey: false });
    await noKey.service.startAutomatic('r1');
    expect(noKey.calls.model).toBe(0);
    expect(noKey.logs[0]).toMatchObject({ outcome: 'skipped', reason: 'no_api_key' });
    const empty = setup({ index: { filesIndexed: 0 } });
    await empty.service.startAutomatic('r1');
    expect(empty.logs[0]).toMatchObject({ outcome: 'skipped', reason: 'nothing_to_tour' });
  });

  it('skips when a generation row already exists and never throws', async () => {
    const t = setup();
    t.repo.gen = { status: 'failed', trigger: 'manual', startedAt: new Date(), finishedAt: null, failureReason: 'timeout' };
    await t.service.startAutomatic('r1');
    expect(t.calls.model).toBe(0);
    t.repo.repoRow = null;
    await expect(t.service.startAutomatic('r1')).resolves.toBeUndefined();
  });
});

describe('outcomes', () => {
  it('AC20: two usable sections are saved as partial', async () => {
    const t = setup({ draft: { architecture: GOOD_DRAFT.architecture, run_locally: GOOD_DRAFT.run_locally } });
    await t.service.startManual(WS, 'r1');
    await t.service.settled();
    expect(t.repo.tour?.criticalPaths.status).toBe('failed');
    expect(t.repo.tour?.architecture.status).toBe('ok');
    expect(t.logs.at(-1)).toMatchObject({ outcome: 'partial', sectionsGenerated: 2 });
  });

  it('AC21: a model error leaves the saved tour unchanged and records the reason', async () => {
    const t = setup();
    await t.service.startManual(WS, 'r1');
    await t.service.settled();
    const saved = t.repo.tour;
    t.setBehaviour(async () => {
      throw new GenerationFailed('model_unavailable');
    });
    await t.service.startManual(WS, 'r1');
    await t.service.settled();
    expect(t.repo.tour).toBe(saved);
    const view = await t.service.view(WS, 'r1');
    expect(view.generation).toMatchObject({ status: 'failed', failure: 'model_unavailable' });
    expect(view.tour).toBe(saved);
  });

  it('AC21: nothing usable fails with no_usable_sections', async () => {
    const t = setup({ draft: { nonsense: true } });
    await t.service.startManual(WS, 'r1');
    await t.service.settled();
    expect(t.repo.tour).toBeNull();
    expect(t.repo.gen).toMatchObject({ status: 'failed', failureReason: 'no_usable_sections' });
  });

  it('an unexpected error becomes internal_error', async () => {
    const t = setup();
    t.setBehaviour(async () => {
      throw new Error('boom');
    });
    await t.service.startManual(WS, 'r1');
    await t.service.settled();
    expect(t.repo.gen?.failureReason).toBe('internal_error');
  });

  it('NFR1: a hanging model fails with timeout and a late answer is not saved', async () => {
    const t = setup({ timeoutMs: 20 });
    let late!: (v: { model: string; draft: unknown }) => void;
    t.setBehaviour(() => new Promise((r) => (late = r)));
    await t.service.startManual(WS, 'r1');
    await t.service.settled();
    expect(t.repo.gen).toMatchObject({ status: 'failed', failureReason: 'timeout' });
    late({ model: 'm', draft: GOOD_DRAFT });
    await new Promise((r) => setImmediate(r));
    expect(t.repo.tour).toBeNull();
    expect(t.repo.gen?.status).toBe('failed');
  });

  it('E13: reapInterrupted turns running into failed/interrupted', async () => {
    const t = setup();
    t.repo.gen = { status: 'running', trigger: 'manual', startedAt: new Date(), finishedAt: null, failureReason: null };
    expect(await t.service.reapInterrupted()).toBe(1);
    expect(t.repo.gen).toMatchObject({ status: 'failed', failureReason: 'interrupted' });
  });
});

describe('limits and logging', () => {
  it('NFR2/NFR4: one model call per generation, none from view', async () => {
    const t = setup();
    await t.service.view(WS, 'r1');
    expect(t.calls).toMatchObject({ facts: 0, model: 0 });
    await t.service.startManual(WS, 'r1');
    await t.service.settled();
    expect(t.calls).toMatchObject({ facts: 1, model: 1 });
  });

  it('NFR5: the model is resolved for the workspace', async () => {
    const t = setup();
    await t.service.view(WS, 'r1');
    expect(t.calls.resolve).toEqual([WS]);
  });

  it('NFR9: exactly one log line per finished generation with every field', async () => {
    const t = setup();
    await t.service.startManual(WS, 'r1');
    await t.service.settled();
    expect(t.logs).toHaveLength(1);
    expect(t.logs[0]).toMatchObject({
      repoId: 'r1',
      trigger: 'manual',
      outcome: 'ok',
      model: 'm',
      sectionsGenerated: 4,
      removedPaths: 0,
      removedCommands: 0,
    });
    expect(typeof t.logs[0]!.durationMs).toBe('number');
  });
});
