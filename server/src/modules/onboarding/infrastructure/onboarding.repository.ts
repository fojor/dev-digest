import { and, eq, gt, inArray, ne, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import {
  CLONE_JOB_KIND,
  INDEX_JOB_KIND,
  REFRESH_JOB_KIND,
  RESYNC_JOB_KIND,
} from '../../_shared/job-kinds.js';
import type { OnboardingRepository } from '../domain/ports.js';
import type { FailureReason, GenerationRecord, GenerationTrigger, Tour, TourRepo } from '../domain/types.js';
import { sectionsToJson, toGeneration, toTour } from './mappers.js';

const BUSY_KINDS = [CLONE_JOB_KIND, INDEX_JOB_KIND, REFRESH_JOB_KIND, RESYNC_JOB_KIND];

type RepoRow = typeof t.repos.$inferSelect;

const toRepo = (r: RepoRow): TourRepo => ({
  id: r.id,
  workspaceId: r.workspaceId,
  owner: r.owner,
  name: r.name,
  fullName: r.fullName,
  cloned: r.clonePath !== null,
});

/** Drizzle implementation of OnboardingRepository: tables `onboarding` and `onboarding_generations`. */
export class DrizzleOnboardingRepository implements OnboardingRepository {
  /** Called when a stored tour cannot be parsed (the page then shows no tour). */
  constructor(
    private readonly db: Db,
    private readonly logUnreadable: (repoId: string) => void = () => undefined,
  ) {}

  async findRepo(workspaceId: string, repoId: string): Promise<TourRepo | null> {
    const [row] = await this.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.id, repoId), eq(t.repos.workspaceId, workspaceId)))
      .limit(1);
    return row ? toRepo(row) : null;
  }

  async findRepoById(repoId: string): Promise<TourRepo | null> {
    const [row] = await this.db.select().from(t.repos).where(eq(t.repos.id, repoId)).limit(1);
    return row ? toRepo(row) : null;
  }

  async isRepoBusy(repoId: string, since: Date, excludeJobId?: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: t.jobs.id })
      .from(t.jobs)
      .where(
        and(
          inArray(t.jobs.kind, BUSY_KINDS),
          inArray(t.jobs.status, ['queued', 'running']),
          sql`${t.jobs.payload}->>'repoId' = ${repoId}`,
          gt(t.jobs.scheduledAt, since),
          ...(excludeJobId ? [ne(t.jobs.id, excludeJobId)] : []),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async getTour(repoId: string): Promise<Tour | null> {
    const [row] = await this.db.select().from(t.onboarding).where(eq(t.onboarding.repoId, repoId)).limit(1);
    if (!row) return null;
    const tour = toTour(row);
    if (!tour) this.logUnreadable(repoId);
    return tour;
  }

  async getGeneration(repoId: string): Promise<GenerationRecord | null> {
    const [row] = await this.db
      .select()
      .from(t.onboardingGenerations)
      .where(eq(t.onboardingGenerations.repoId, repoId))
      .limit(1);
    return row ? toGeneration(row) : null;
  }

  async claimGeneration(repoId: string, trigger: GenerationTrigger, startedAt: Date): Promise<boolean> {
    const rows = await this.db
      .insert(t.onboardingGenerations)
      .values({ repoId, status: 'running', trigger, startedAt })
      .onConflictDoUpdate({
        target: t.onboardingGenerations.repoId,
        set: { status: 'running', trigger, startedAt, finishedAt: null, failureReason: null },
        setWhere: ne(t.onboardingGenerations.status, 'running'),
      })
      .returning({ repoId: t.onboardingGenerations.repoId });
    return rows.length > 0;
  }

  async completeGeneration(repoId: string, startedAt: Date, tour: Tour): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const done = await tx
        .update(t.onboardingGenerations)
        .set({ status: 'succeeded', finishedAt: new Date(), failureReason: null })
        .where(this.runningWhere(repoId, startedAt))
        .returning({ repoId: t.onboardingGenerations.repoId });
      if (done.length === 0) return false;
      const values = {
        json: sectionsToJson(tour),
        commitSha: tour.commitSha,
        filesIndexed: tour.filesIndexed,
        indexPartial: tour.indexPartial,
        generatedAt: tour.generatedAt,
      };
      await tx
        .insert(t.onboarding)
        .values({ repoId, ...values })
        .onConflictDoUpdate({ target: t.onboarding.repoId, set: values });
      return true;
    });
  }

  async failGeneration(repoId: string, startedAt: Date, reason: FailureReason): Promise<boolean> {
    const rows = await this.db
      .update(t.onboardingGenerations)
      .set({ status: 'failed', finishedAt: new Date(), failureReason: reason })
      .where(this.runningWhere(repoId, startedAt))
      .returning({ repoId: t.onboardingGenerations.repoId });
    return rows.length > 0;
  }

  async failAllRunning(reason: FailureReason): Promise<number> {
    const rows = await this.db
      .update(t.onboardingGenerations)
      .set({ status: 'failed', finishedAt: new Date(), failureReason: reason })
      .where(eq(t.onboardingGenerations.status, 'running'))
      .returning({ repoId: t.onboardingGenerations.repoId });
    return rows.length;
  }

  private runningWhere(repoId: string, startedAt: Date) {
    return and(
      eq(t.onboardingGenerations.repoId, repoId),
      eq(t.onboardingGenerations.status, 'running'),
      eq(t.onboardingGenerations.startedAt, startedAt),
    );
  }
}
