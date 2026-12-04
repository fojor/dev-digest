import type { Provider } from '@devdigest/shared';

/** The repo as the onboarding use cases see it. */
export interface TourRepo {
  id: string;
  workspaceId: string;
  owner: string;
  name: string;
  fullName: string;
  /** A clone exists on disk (`clone_path` is set). */
  cloned: boolean;
}

/** What onboarding needs to know about the repo-intel index. `sha` is '' when nothing was indexed. */
export interface IndexSnapshot {
  status: string;
  degraded: boolean;
  sha: string;
  filesIndexed: number;
  partial: boolean;
}

export type Readiness = 'ready' | 'not_ready' | 'nothing_to_tour' | 'no_api_key';
export type GenerationTrigger = 'auto' | 'manual';

export type FailureReason =
  | 'timeout'
  | 'no_credentials'
  | 'model_unavailable'
  | 'unreadable_answer'
  | 'no_usable_sections'
  | 'interrupted'
  | 'internal_error';

export interface GenerationRecord {
  status: 'running' | 'failed' | 'succeeded';
  trigger: GenerationTrigger;
  startedAt: Date;
  finishedAt: Date | null;
  failureReason: FailureReason | null;
}

export interface FileItem {
  path: string;
  kind: 'file' | 'dir';
  reason: string;
}

export interface Command {
  command: string;
  source: string;
}

export interface Diagram {
  components: { id: string; label: string; path: string | null }[];
  connections: { from: string; to: string }[];
}

export type SectionResult<T> = ({ status: 'ok' } & T) | { status: 'failed' };

export interface TourSections {
  architecture: SectionResult<{ paragraphs: string[]; diagram: Diagram | null }>;
  criticalPaths: SectionResult<{ items: FileItem[] }>;
  runLocally: SectionResult<{ items: Command[] }>;
  readingPath: SectionResult<{ items: FileItem[] }>;
}

export interface Tour extends TourSections {
  commitSha: string;
  filesIndexed: number;
  indexPartial: boolean;
  generatedAt: Date;
}

export type FactKind = 'readme' | 'doc' | 'manifest' | 'code';

export interface FactFile {
  path: string;
  kind: FactKind;
  content: string;
}

/** All files and folders at a commit. */
export interface RepoTree {
  files: ReadonlySet<string>;
  dirs: ReadonlySet<string>;
}

/** Everything the model may see (and grounding may check against) for one generation. */
export interface RepoFacts {
  repoFullName: string;
  sha: string;
  tree: RepoTree;
  /** Layout lines for the prompt (dirs to depth 3 and root files). */
  listing: string[];
  ranked: string[];
  chains: string[][];
  repoMap: string;
  files: FactFile[];
}

export interface ModelChoice {
  provider: Provider;
  model: string;
}

/** The single log line emitted per finished generation (NFR9). */
export interface GenerationLogLine {
  repoId: string;
  trigger: GenerationTrigger;
  outcome: 'ok' | 'partial' | 'failed' | 'skipped';
  reason?: string;
  model?: string;
  durationMs: number;
  sectionsGenerated: number;
  removedPaths: number;
  removedCommands: number;
}
