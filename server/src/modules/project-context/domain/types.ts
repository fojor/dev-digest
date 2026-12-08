export type DocType = 'specs' | 'docs' | 'insights' | 'other';

export type SkipReason =
  | 'not_found'
  | 'outside_roots'
  | 'not_text'
  | 'not_regular_file'
  | 'too_large'
  | 'invalid_path'
  | 'head_unavailable';

export type AttachmentState = 'ok' | 'outside_roots' | 'missing';

export type Origin = 'agent' | 'skill';

export type GlobProblem = 'empty' | 'absolute' | 'parent_segment' | 'unbalanced' | 'invalid_char';

export type RootsProblem = GlobProblem | 'empty_list';

export type WriteRejection = 'not_md' | 'unsafe_path' | 'excluded_dir' | 'outside_roots' | 'symlink';

export type EntryKind = 'file' | 'symlink' | 'submodule' | 'dir';

export interface RepoRef {
  owner: string;
  name: string;
}

export interface RepoInfo extends RepoRef {
  id: string;
  /** Null until the first successful clone. */
  clonePath: string | null;
}

export interface WorkingTreeEntry {
  path: string;
  size: number;
  mtimeMs: number;
}

export interface ProjectDocInfo {
  path: string;
  folder: string;
  type: DocType;
  tokens: number | null;
  readable: boolean;
  uncommitted: boolean;
  usedBy: { agents: number; skills: number };
}

export interface ContextSnapshot {
  repoId: string;
  status: 'ready' | 'not_ready';
  roots: string[];
  rootsDefault: boolean;
  scannedAt: Date | null;
  docs: ProjectDocInfo[];
}

export interface DocContent {
  path: string;
  type: DocType;
  content: string;
  tokens: number | null;
  uncommitted: boolean;
}

export interface AttachedDoc {
  path: string;
  state: AttachmentState;
}

export interface InheritedDoc extends AttachedDoc {
  skillId: string;
  skillName: string;
}

export interface AgentContextView {
  repoId: string;
  attached: AttachedDoc[];
  inherited: InheritedDoc[];
}

export interface SkillContextView {
  repoId: string;
  attached: AttachedDoc[];
}

export interface SkillAttachments {
  skillId: string;
  skillName: string;
  paths: string[];
}

export interface RunAttachment {
  path: string;
  origin: Origin;
  skillName: string | null;
}

export interface RunDoc extends RunAttachment {
  text: string;
}

export interface RunSkip extends RunAttachment {
  reason: SkipReason;
}

export interface RunResolution {
  docs: RunDoc[];
  skipped: RunSkip[];
}
