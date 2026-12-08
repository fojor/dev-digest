/**
 * In-process events about repo indexing (shared kernel). repo-intel emits;
 * other modules (onboarding) subscribe — neither imports the other.
 */
export interface FirstIndexCompleted {
  repoId: string;
  /** The commit the first completed index was built from. */
  sha: string;
  filesIndexed: number;
  /** The job that emitted this event; it is still `running` when listeners fire, so it must not count as busy. */
  jobId?: string;
}

export interface IndexEvents {
  /** Listeners are fire-and-forget; their errors are logged, never thrown into the emitter. */
  onFirstIndexCompleted(listener: (e: FirstIndexCompleted) => void | Promise<void>): void;
  emitFirstIndexCompleted(e: FirstIndexCompleted): void;
}
