import type { EntryKind, RepoInfo, RepoRef, WorkingTreeEntry } from './types.js';

export type TokenCounter = (text: string) => number;
export type DocRenderer = (doc: { path: string; text: string }) => string;

export interface ContextRepository {
  getRoots(repoId: string): Promise<string[] | null>;
  setRoots(workspaceId: string, repoId: string, patterns: string[]): Promise<void>;
  agentPaths(agentId: string, repoId: string): Promise<string[]>;
  skillPaths(skillId: string, repoId: string): Promise<string[]>;
  replaceAgentPaths(agentId: string, repoId: string, paths: string[]): Promise<void>;
  replaceSkillPaths(skillId: string, repoId: string, paths: string[]): Promise<void>;
  /** Number of distinct agents / skills attaching each path in the repo. */
  usedByCounts(repoId: string): Promise<Map<string, { agents: number; skills: number }>>;
}

export interface RepoLookup {
  get(workspaceId: string, repoId: string): Promise<RepoInfo | undefined>;
}

export interface OwnerLookup {
  agentExists(workspaceId: string, agentId: string): Promise<boolean>;
  skillExists(workspaceId: string, skillId: string): Promise<boolean>;
  /** Skills enabled globally and on the agent link, in link order. */
  enabledSkillsForAgent(agentId: string): Promise<{ id: string; name: string }[]>;
}

export interface WorkingTreeDocs {
  isCloneReady(clonePath: string | null): Promise<boolean>;
  listMarkdown(root: string): Promise<WorkingTreeEntry[]>;
  /** `missing` also covers files outside the clone and non-regular files. */
  readText(root: string, path: string, maxBytes: number): Promise<TextRead>;
  /** Throws ContextDocExists / ContextPathRejected. */
  writeText(root: string, path: string, content: string, overwrite: boolean): Promise<void>;
}

export type TextRead = { kind: 'ok'; text: string } | { kind: 'missing' } | { kind: 'too_large' };

export type CommitRead =
  | { kind: 'ok'; text: string }
  | { kind: 'missing' }
  | { kind: 'too_large' }
  | { kind: 'no_object' };

export interface CommitDocs {
  /** Kinds of the given paths in the commit; null when the commit object is not in the clone. */
  entryKinds(repo: RepoRef, sha: string, paths: string[]): Promise<Record<string, EntryKind> | null>;
  read(repo: RepoRef, sha: string, path: string, maxBytes: number): Promise<CommitRead>;
  fetchHead(repo: RepoRef, prNumber: number): Promise<void>;
  headSha(repo: RepoRef): Promise<string | null>;
}
