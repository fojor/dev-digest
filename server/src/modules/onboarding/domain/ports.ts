import type {
  FailureReason,
  GenerationRecord,
  GenerationTrigger,
  IndexSnapshot,
  ModelChoice,
  RepoFacts,
  Tour,
  TourRepo,
} from './types.js';
import type { Provider } from '@devdigest/shared';

export interface OnboardingRepository {
  /** Workspace-scoped lookup (the HTTP path). */
  findRepo(workspaceId: string, repoId: string): Promise<TourRepo | null>;
  /** Unscoped lookup (the automatic path, which has no request). */
  findRepoById(repoId: string): Promise<TourRepo | null>;
  /** A clone/index job for this repo (other than `excludeJobId`) is queued or running and was scheduled after `since`. */
  isRepoBusy(repoId: string, since: Date, excludeJobId?: string): Promise<boolean>;
  getTour(repoId: string): Promise<Tour | null>;
  getGeneration(repoId: string): Promise<GenerationRecord | null>;
  /** Atomically claim the repo's generation slot. False when one is already running. */
  claimGeneration(repoId: string, trigger: GenerationTrigger, startedAt: Date): Promise<boolean>;
  /** Save the tour and mark the generation succeeded, only while `(repoId, startedAt)` is still running. */
  completeGeneration(repoId: string, startedAt: Date, tour: Tour): Promise<boolean>;
  failGeneration(repoId: string, startedAt: Date, reason: FailureReason): Promise<boolean>;
  failAllRunning(reason: FailureReason): Promise<number>;
}

export interface IndexReader {
  state(repoId: string): Promise<IndexSnapshot>;
}

export interface ModelAccess {
  resolve(workspaceId: string): Promise<ModelChoice>;
  hasKey(provider: Provider): Promise<boolean>;
}

export interface RepoFactsSource {
  gather(repo: TourRepo, sha: string): Promise<RepoFacts>;
}

export interface TourModel {
  /** Exactly one model request. Rejects with `GenerationFailed` carrying the reason. */
  generate(input: {
    workspaceId: string;
    facts: RepoFacts;
    timeoutMs: number;
  }): Promise<{ model: string; draft: unknown }>;
}
