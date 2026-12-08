import type {
  BlastFact,
  BriefMessage,
  BriefModelStatus,
  BriefRecord,
  ContextDoc,
  DiffFile,
  GeneratorResult,
  IntentFact,
  LineRange,
  LinkedIssue,
  PullInfo,
} from './types.js';

export interface BriefRepository {
  /** The PR when it belongs to the workspace, else undefined. */
  findPull(workspaceId: string, prId: string): Promise<PullInfo | undefined>;
  /** The stored document; undefined when there is none or it does not parse (legacy rows). */
  find(prId: string): Promise<BriefRecord | undefined>;
  save(prId: string, record: BriefRecord): Promise<void>;
  /** New-side changed line ranges per file path (numbers only; patches never leave the repository). */
  changedRanges(prId: string): Promise<Map<string, LineRange[]>>;
}

/** Stored intent of the PR (no model call); null when there is none usable. */
export interface IntentFacts {
  forPull(workspaceId: string, prId: string): Promise<IntentFact | null>;
}

export interface BlastFacts {
  forPull(workspaceId: string, prId: string): Promise<BlastFact>;
}

export interface DiffFacts {
  forPull(workspaceId: string, prId: string): Promise<DiffFile[]>;
}

export interface ContextDocsSource {
  enabledAgents(workspaceId: string): Promise<{ id: string; name: string }[]>;
  docsForAgent(input: {
    workspaceId: string;
    agentId: string;
    repoId: string;
    repo: { owner: string; name: string };
    prNumber: number;
    headSha: string;
  }): Promise<ContextDoc[]>;
}

export interface LinkedIssueSource {
  /** At most one issue, closing first, same repo only. Never throws. */
  firstLinked(
    repo: { owner: string; name: string },
    prNumber: number,
    body: string,
  ): Promise<LinkedIssue | null>;
}

/** Which model the Risk Brief uses for a workspace and whether its provider is keyed. */
export interface BriefModelAccess {
  status(workspaceId: string): Promise<BriefModelStatus>;
}

export interface BriefGenerator {
  generate(
    workspaceId: string,
    messages: BriefMessage[],
    opts: { timeoutMs: number; sessionId: string },
  ): Promise<GeneratorResult>;
}
