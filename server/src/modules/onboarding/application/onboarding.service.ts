import {
  GenerationFailed,
  OnboardingInProgress,
  OnboardingNoApiKey,
  OnboardingNothingToTour,
  OnboardingRepoNotReady,
  RepoNotFound,
} from '../domain/errors.js';
import { groundSections } from '../domain/grounding.js';
import { normalizeDraft } from '../domain/normalize.js';
import type { IndexReader, ModelAccess, OnboardingRepository, RepoFactsSource, TourModel } from '../domain/ports.js';
import {
  BUSY_WINDOW_MS,
  GENERATION_TIMEOUT_MS,
  autoRunAllowed,
  countOkSections,
  isStale,
  outcomeOf,
  readinessOf,
} from '../domain/policies.js';
import type {
  FailureReason,
  GenerationLogLine,
  GenerationTrigger,
  IndexSnapshot,
  Readiness,
  Tour,
  TourRepo,
  TourSections,
} from '../domain/types.js';
import type { Provider } from '@devdigest/shared';

export interface OnboardingDeps {
  repo: OnboardingRepository;
  index: IndexReader;
  models: ModelAccess;
  facts: RepoFactsSource;
  model: TourModel;
  log: (line: GenerationLogLine) => void;
  logError: (event: string, err: unknown) => void;
  now?: () => Date;
  timeoutMs?: number;
}

/** What the read endpoint returns: everything the page needs, already decided. */
export interface OnboardingViewModel {
  repo: TourRepo;
  readiness: Readiness;
  provider: Provider;
  latestSha: string | null;
  stale: boolean;
  generation: {
    status: 'idle' | 'running' | 'failed';
    trigger: GenerationTrigger | null;
    startedAt: Date | null;
    failure: FailureReason | null;
  };
  tour: Tour | null;
}

interface Assessment {
  readiness: Readiness;
  index: IndexSnapshot;
  provider: Provider;
}

/**
 * Onboarding Tour use cases. Generation runs in-process in the background (not as a JobRunner
 * job: its retries and timeout would break the one-request and 120 s rules); the
 * `onboarding_generations` claim serialises runs across tabs and the automatic path.
 */
export class OnboardingService {
  private readonly inFlight = new Set<Promise<void>>();

  constructor(private readonly d: OnboardingDeps) {}

  private now(): Date {
    return (this.d.now ?? (() => new Date()))();
  }

  private async assess(repo: TourRepo, workspaceId: string, excludeJobId?: string): Promise<Assessment> {
    const since = new Date(this.now().getTime() - BUSY_WINDOW_MS);
    const [index, busy, choice] = await Promise.all([
      this.d.index.state(repo.id),
      this.d.repo.isRepoBusy(repo.id, since, excludeJobId),
      this.d.models.resolve(workspaceId),
    ]);
    const hasKey = await this.d.models.hasKey(choice.provider);
    return { readiness: readinessOf({ repo, busy, index, hasKey }), index, provider: choice.provider };
  }

  async view(workspaceId: string, repoId: string): Promise<OnboardingViewModel> {
    const repo = await this.d.repo.findRepo(workspaceId, repoId);
    if (!repo) throw new RepoNotFound();
    const [assessment, generation, tour] = await Promise.all([
      this.assess(repo, workspaceId),
      this.d.repo.getGeneration(repo.id),
      this.d.repo.getTour(repo.id),
    ]);
    const { index } = assessment;
    return {
      repo,
      readiness: assessment.readiness,
      provider: assessment.provider,
      latestSha: index.sha === '' ? null : index.sha,
      stale: isStale(tour, index),
      generation:
        generation?.status === 'running'
          ? { status: 'running', trigger: generation.trigger, startedAt: generation.startedAt, failure: null }
          : generation?.status === 'failed'
            ? {
                status: 'failed',
                trigger: generation.trigger,
                startedAt: generation.startedAt,
                failure: generation.failureReason ?? 'internal_error',
              }
            : { status: 'idle', trigger: null, startedAt: null, failure: null },
      tour,
    };
  }

  async startManual(workspaceId: string, repoId: string): Promise<OnboardingViewModel> {
    const repo = await this.d.repo.findRepo(workspaceId, repoId);
    if (!repo) throw new RepoNotFound();
    const a = await this.assess(repo, workspaceId);
    if (a.readiness === 'not_ready') throw new OnboardingRepoNotReady();
    if (a.readiness === 'nothing_to_tour') throw new OnboardingNothingToTour();
    if (a.readiness === 'no_api_key') throw new OnboardingNoApiKey(a.provider);
    const startedAt = this.now();
    if (!(await this.d.repo.claimGeneration(repo.id, 'manual', startedAt))) throw new OnboardingInProgress();
    void this.track(this.execute(repo, 'manual', startedAt, a.index));
    return this.view(workspaceId, repoId);
  }

  /** The run after a repo's first completed index. Never throws. */
  async startAutomatic(repoId: string, emittingJobId?: string): Promise<void> {
    try {
      const repo = await this.d.repo.findRepoById(repoId);
      if (!repo) return this.skipped(repoId, 'repo_not_found');
      const a = await this.assess(repo, repo.workspaceId, emittingJobId);
      const [tour, generation] = await Promise.all([this.d.repo.getTour(repo.id), this.d.repo.getGeneration(repo.id)]);
      if (!autoRunAllowed({ readiness: a.readiness, hasTour: tour !== null, hasGeneration: generation !== null })) {
        return this.skipped(repoId, tour ? 'has_tour' : generation ? 'has_generation' : a.readiness);
      }
      const startedAt = this.now();
      if (!(await this.d.repo.claimGeneration(repo.id, 'auto', startedAt))) return this.skipped(repoId, 'in_progress');
      await this.track(this.execute(repo, 'auto', startedAt, a.index));
    } catch (err) {
      this.d.logError('onboarding: automatic start failed', err);
    }
  }

  /** Boot reaper: a restart leaves `running` rows behind (AC21 "server restart"). */
  reapInterrupted(): Promise<number> {
    return this.d.repo.failAllRunning('interrupted');
  }

  /** Resolves when every started generation has finished (tests, graceful shutdown). */
  async settled(): Promise<void> {
    while (this.inFlight.size > 0) await Promise.allSettled([...this.inFlight]);
  }

  private track(p: Promise<void>): Promise<void> {
    const guarded = p.catch((err) => this.d.logError('onboarding: generation crashed', err));
    this.inFlight.add(guarded);
    void guarded.finally(() => this.inFlight.delete(guarded));
    return guarded;
  }

  private skipped(repoId: string, reason: string): void {
    this.d.log({
      repoId,
      trigger: 'auto',
      outcome: 'skipped',
      reason,
      durationMs: 0,
      sectionsGenerated: 0,
      removedPaths: 0,
      removedCommands: 0,
    });
  }

  private async execute(
    repo: TourRepo,
    trigger: GenerationTrigger,
    startedAt: Date,
    index: IndexSnapshot,
  ): Promise<void> {
    const timeoutMs = this.d.timeoutMs ?? GENERATION_TIMEOUT_MS;
    const t0 = this.now().getTime();
    const line: GenerationLogLine = {
      repoId: repo.id,
      trigger,
      outcome: 'failed',
      durationMs: 0,
      sectionsGenerated: 0,
      removedPaths: 0,
      removedCommands: 0,
    };
    try {
      const produced = await this.withDeadline(this.produce(repo, index, t0 + timeoutMs), timeoutMs);
      line.model = produced.model;
      line.sectionsGenerated = countOkSections(produced.sections);
      line.removedPaths = produced.removed.paths;
      line.removedCommands = produced.removed.commands;
      const tour: Tour = {
        ...produced.sections,
        commitSha: index.sha,
        filesIndexed: index.filesIndexed,
        indexPartial: index.partial,
        generatedAt: this.now(),
      };
      if (await this.d.repo.completeGeneration(repo.id, startedAt, tour)) {
        line.outcome = outcomeOf(produced.sections);
      } else {
        line.reason = 'superseded';
      }
    } catch (err) {
      const reason: FailureReason = err instanceof GenerationFailed ? err.reason : 'internal_error';
      line.reason = reason;
      if (!(err instanceof GenerationFailed)) this.d.logError('onboarding: generation error', err);
      try {
        await this.d.repo.failGeneration(repo.id, startedAt, reason);
      } catch (e) {
        this.d.logError('onboarding: could not record failure', e);
      }
    } finally {
      line.durationMs = this.now().getTime() - t0;
      this.d.log(line);
    }
  }

  private async produce(
    repo: TourRepo,
    index: IndexSnapshot,
    deadlineAt: number,
  ): Promise<{ sections: TourSections; removed: { paths: number; commands: number }; model: string }> {
    const facts = await this.d.facts.gather(repo, index.sha);
    const remaining = Math.max(1, deadlineAt - this.now().getTime());
    const { model, draft } = await this.d.model.generate({
      workspaceId: repo.workspaceId,
      facts,
      timeoutMs: remaining,
    });
    const normalized = normalizeDraft(draft);
    const usable = [normalized.architecture, normalized.criticalPaths, normalized.runLocally, normalized.readingPath];
    if (!usable.some((s) => s.usable)) throw new GenerationFailed('no_usable_sections');
    const sources = new Map(facts.files.map((f) => [f.path, f.content]));
    const { sections, removed } = groundSections(normalized, { tree: facts.tree, sources });
    return { sections, removed, model };
  }

  private withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
    work.catch(() => undefined); // a late failure after the deadline must not become an unhandled rejection
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new GenerationFailed('timeout')), ms);
      work.then(
        (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        (e) => {
          clearTimeout(timer);
          reject(e);
        },
      );
    });
  }
}
