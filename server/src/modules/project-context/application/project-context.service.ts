import { RepoNotFound } from '../../_shared/domain/errors.js';
import {
  ContextAgentNotFound,
  ContextDocNotFound,
  ContextDocTooLarge,
  ContextPathRejected,
  ContextRepoNotReady,
  ContextSkillNotFound,
  InvalidContextRoots,
} from '../domain/errors.js';
import type {
  CommitDocs,
  ContextRepository,
  DocRenderer,
  OwnerLookup,
  RepoLookup,
  TokenCounter,
  WorkingTreeDocs,
} from '../domain/ports.js';
import {
  DEFAULT_ROOTS,
  MAX_DOC_READ_BYTES,
  MAX_UPLOAD_BYTES,
  attachmentState,
  checkWriteTarget,
  compileRoots,
  docFolder,
  docType,
  isPlainFileName,
  isProbablyText,
  isSafeDocPath,
  mergeRunAttachments,
  normalizeAttachmentPaths,
  targetPathFor,
  validateRoots,
} from '../domain/policies.js';
import type {
  AgentContextView,
  ContextSnapshot,
  DocContent,
  InheritedDoc,
  ProjectDocInfo,
  RepoInfo,
  RepoRef,
  RunDoc,
  RunResolution,
  RunSkip,
  SkillContextView,
} from '../domain/types.js';

export interface ProjectContextDeps {
  repo: ContextRepository;
  repos: RepoLookup;
  owners: OwnerLookup;
  tree: WorkingTreeDocs;
  commits: CommitDocs;
  countTokens: TokenCounter;
  renderDoc: DocRenderer;
  now?: () => Date;
}

export interface ResolveForRunInput {
  workspaceId: string;
  agentId: string;
  repoId: string;
  repo: RepoRef;
  prNumber: number;
  headSha: string;
}

type ScannedDoc = Omit<ProjectDocInfo, 'usedBy'>;
type Snapshot = Omit<ContextSnapshot, 'docs'> & { docs: ScannedDoc[] };

const READ_BATCH = 50;
const UNCOMMITTED_CHUNK = 200;

export class ProjectContextService {
  private readonly snapshots = new Map<string, Snapshot>();
  /** key `repoId|path|size|mtimeMs` → tokens (null = not readable as text). */
  private readonly tokenCache = new Map<string, number | null>();

  constructor(private readonly d: ProjectContextDeps) {}

  // ---------------------------------------------------------------- page

  async listing(workspaceId: string, repoId: string): Promise<ContextSnapshot> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const snap = this.snapshots.get(repoId) ?? (await this.scan(repo));
    return this.withUsage(snap);
  }

  async refresh(workspaceId: string, repoId: string): Promise<ContextSnapshot> {
    const repo = await this.requireRepo(workspaceId, repoId);
    return this.withUsage(await this.scan(repo));
  }

  async docContent(workspaceId: string, repoId: string, path: string): Promise<DocContent> {
    const repo = await this.requireReadyRepo(workspaceId, repoId);
    const { roots } = await this.rootsFor(repoId);
    if (!isSafeDocPath(path)) throw new ContextPathRejected('unsafe_path');
    if (!compileRoots(roots)(path)) throw new ContextPathRejected('outside_roots');
    const read = await this.d.tree.readText(repo.clonePath!, path, MAX_DOC_READ_BYTES);
    if (read.kind === 'missing') throw new ContextDocNotFound();
    if (read.kind === 'too_large') throw new ContextDocTooLarge(MAX_DOC_READ_BYTES);
    const text = read.text;
    const readable = isProbablyText(text);
    return {
      path,
      type: docType(path),
      content: readable ? text : '',
      tokens: readable ? this.d.countTokens(this.d.renderDoc({ path, text })) : null,
      uncommitted: await this.isUncommitted(repo, path),
    };
  }

  async setRoots(workspaceId: string, repoId: string, roots: string[]): Promise<ContextSnapshot> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const problem = validateRoots(roots);
    if (problem) throw new InvalidContextRoots(problem);
    await this.d.repo.setRoots(workspaceId, repoId, roots);
    return this.withUsage(await this.scan(repo));
  }

  async createDoc(
    workspaceId: string,
    repoId: string,
    input: { folder: string; name: string; content: string; overwrite?: boolean },
  ): Promise<ProjectDocInfo> {
    const repo = await this.requireReadyRepo(workspaceId, repoId);
    if (Buffer.byteLength(input.content, 'utf8') > MAX_UPLOAD_BYTES) {
      throw new ContextDocTooLarge(MAX_UPLOAD_BYTES);
    }
    if (!isPlainFileName(input.name)) throw new ContextPathRejected('unsafe_path');
    const path = targetPathFor(input.folder, input.name);
    const { roots } = await this.rootsFor(repoId);
    const rejection = checkWriteTarget(path, roots);
    if (rejection) throw new ContextPathRejected(rejection);
    await this.d.tree.writeText(repo.clonePath!, path, input.content, input.overwrite === true);
    const snap = await this.scan(repo);
    const doc = (await this.withUsage(snap)).docs.find((x) => x.path === path);
    if (doc) return doc;
    return {
      path,
      folder: docFolder(path),
      type: docType(path),
      tokens: null,
      readable: false,
      uncommitted: true,
      usedBy: { agents: 0, skills: 0 },
    };
  }

  // ---------------------------------------------------------------- attachments

  async agentContext(workspaceId: string, agentId: string, repoId: string): Promise<AgentContextView> {
    if (!(await this.d.owners.agentExists(workspaceId, agentId))) throw new ContextAgentNotFound();
    const repo = await this.requireRepo(workspaceId, repoId);
    const { roots, listed } = await this.stateBasis(repo);
    const own = await this.d.repo.agentPaths(agentId, repoId);
    const ownSet = new Set(own);
    const inherited: InheritedDoc[] = [];
    const seen = new Set<string>();
    for (const skill of await this.d.owners.enabledSkillsForAgent(agentId)) {
      for (const path of await this.d.repo.skillPaths(skill.id, repoId)) {
        if (ownSet.has(path) || seen.has(path)) continue;
        seen.add(path);
        inherited.push({
          path,
          state: attachmentState(path, roots, listed),
          skillId: skill.id,
          skillName: skill.name,
        });
      }
    }
    return {
      repoId,
      attached: own.map((path) => ({ path, state: attachmentState(path, roots, listed) })),
      inherited,
    };
  }

  async setAgentContext(
    workspaceId: string,
    agentId: string,
    repoId: string,
    paths: string[],
  ): Promise<AgentContextView> {
    if (!(await this.d.owners.agentExists(workspaceId, agentId))) throw new ContextAgentNotFound();
    await this.requireRepo(workspaceId, repoId);
    await this.d.repo.replaceAgentPaths(agentId, repoId, normalizeAttachmentPaths(paths));
    return this.agentContext(workspaceId, agentId, repoId);
  }

  async skillContext(workspaceId: string, skillId: string, repoId: string): Promise<SkillContextView> {
    if (!(await this.d.owners.skillExists(workspaceId, skillId))) throw new ContextSkillNotFound();
    const repo = await this.requireRepo(workspaceId, repoId);
    const { roots, listed } = await this.stateBasis(repo);
    const paths = await this.d.repo.skillPaths(skillId, repoId);
    return { repoId, attached: paths.map((path) => ({ path, state: attachmentState(path, roots, listed) })) };
  }

  async setSkillContext(
    workspaceId: string,
    skillId: string,
    repoId: string,
    paths: string[],
  ): Promise<SkillContextView> {
    if (!(await this.d.owners.skillExists(workspaceId, skillId))) throw new ContextSkillNotFound();
    await this.requireRepo(workspaceId, repoId);
    await this.d.repo.replaceSkillPaths(skillId, repoId, normalizeAttachmentPaths(paths));
    return this.skillContext(workspaceId, skillId, repoId);
  }

  // ---------------------------------------------------------------- review run

  /** Reads the attached docs from the PR head commit. Never throws for one document. */
  async resolveForRun(input: ResolveForRunInput): Promise<RunResolution> {
    const { workspaceId, agentId, repoId, repo, prNumber, headSha } = input;
    const own = await this.d.repo.agentPaths(agentId, repoId);
    const skills: { skillId: string; skillName: string; paths: string[] }[] = [];
    for (const s of await this.d.owners.enabledSkillsForAgent(agentId)) {
      skills.push({ skillId: s.id, skillName: s.name, paths: await this.d.repo.skillPaths(s.id, repoId) });
    }
    const merged = mergeRunAttachments(own, skills);
    if (merged.length === 0) return { docs: [], skipped: [] };

    const info = await this.d.repos.get(workspaceId, repoId);
    if (!info || !(await this.d.tree.isCloneReady(info.clonePath))) {
      return { docs: [], skipped: merged.map((a) => ({ ...a, reason: 'head_unavailable' as const })) };
    }

    const { roots } = await this.rootsFor(repoId);
    const inRoots = compileRoots(roots);
    const skipByPath = new Map<string, RunSkip>();
    const candidates = [];
    for (const a of merged) {
      if (!isSafeDocPath(a.path)) skipByPath.set(a.path, { ...a, reason: 'invalid_path' });
      else if (!inRoots(a.path)) skipByPath.set(a.path, { ...a, reason: 'outside_roots' });
      else candidates.push(a);
    }

    let kinds = candidates.length ? await this.safeKinds(repo, headSha, candidates.map((c) => c.path)) : {};
    if (kinds === null) {
      await this.d.commits.fetchHead(repo, prNumber).catch(() => undefined);
      kinds = await this.safeKinds(repo, headSha, candidates.map((c) => c.path));
    }
    const docsByPath = new Map<string, RunDoc>();
    if (kinds === null) {
      for (const a of candidates) skipByPath.set(a.path, { ...a, reason: 'head_unavailable' });
    } else {
      const known = kinds;
      await Promise.all(
        candidates.map(async (a) => {
          const kind = known[a.path];
          if (!kind) return void skipByPath.set(a.path, { ...a, reason: 'not_found' });
          if (kind !== 'file') return void skipByPath.set(a.path, { ...a, reason: 'not_regular_file' });
          try {
            const r = await this.d.commits.read(repo, headSha, a.path, MAX_DOC_READ_BYTES);
            if (r.kind === 'missing') skipByPath.set(a.path, { ...a, reason: 'not_found' });
            else if (r.kind === 'too_large') skipByPath.set(a.path, { ...a, reason: 'too_large' });
            else if (r.kind === 'no_object') skipByPath.set(a.path, { ...a, reason: 'head_unavailable' });
            else if (!isProbablyText(r.text)) skipByPath.set(a.path, { ...a, reason: 'not_text' });
            else docsByPath.set(a.path, { ...a, text: r.text });
          } catch {
            skipByPath.set(a.path, { ...a, reason: 'head_unavailable' });
          }
        }),
      );
    }
    const docs: RunDoc[] = [];
    const skipped: RunSkip[] = [];
    for (const a of merged) {
      const d = docsByPath.get(a.path);
      const s = skipByPath.get(a.path);
      if (d) docs.push(d);
      else if (s) skipped.push(s);
    }
    return { docs, skipped };
  }

  // ---------------------------------------------------------------- internals

  /** `null` = the commit is not in the clone. */
  private async safeKinds(repo: RepoRef, sha: string, paths: string[]) {
    try {
      return await this.d.commits.entryKinds(repo, sha, paths);
    } catch {
      return null;
    }
  }

  private async requireRepo(workspaceId: string, repoId: string): Promise<RepoInfo> {
    const repo = await this.d.repos.get(workspaceId, repoId);
    if (!repo) throw new RepoNotFound();
    return repo;
  }

  private async requireReadyRepo(workspaceId: string, repoId: string): Promise<RepoInfo> {
    const repo = await this.requireRepo(workspaceId, repoId);
    if (!(await this.d.tree.isCloneReady(repo.clonePath))) throw new ContextRepoNotReady();
    return repo;
  }

  private async rootsFor(repoId: string): Promise<{ roots: string[]; isDefault: boolean }> {
    const stored = await this.d.repo.getRoots(repoId);
    return stored ? { roots: stored, isDefault: false } : { roots: [...DEFAULT_ROOTS], isDefault: true };
  }

  private async stateBasis(repo: RepoInfo): Promise<{ roots: string[]; listed: Set<string> | null }> {
    const snap = this.snapshots.get(repo.id) ?? (await this.scan(repo));
    return {
      roots: snap.roots,
      listed: snap.status === 'ready' ? new Set(snap.docs.map((x) => x.path)) : null,
    };
  }

  private async withUsage(snap: Snapshot): Promise<ContextSnapshot> {
    const usage = await this.d.repo.usedByCounts(snap.repoId);
    return {
      ...snap,
      docs: snap.docs.map((x) => ({ ...x, usedBy: usage.get(x.path) ?? { agents: 0, skills: 0 } })),
    };
  }

  private async isUncommitted(repo: RepoInfo, path: string): Promise<boolean> {
    const set = await this.committedPaths(repo, [path]);
    return set ? !set.has(path) : false;
  }

  /** Paths present in the HEAD tree; null when HEAD cannot be inspected. */
  private async committedPaths(repo: RepoInfo, paths: string[]): Promise<Set<string> | null> {
    try {
      const head = await this.d.commits.headSha(repo);
      if (!head) return null;
      const found = new Set<string>();
      for (let i = 0; i < paths.length; i += UNCOMMITTED_CHUNK) {
        const kinds = await this.d.commits.entryKinds(repo, head, paths.slice(i, i + UNCOMMITTED_CHUNK));
        if (!kinds) return null;
        for (const p of Object.keys(kinds)) found.add(p);
      }
      return found;
    } catch {
      return null;
    }
  }

  private async scan(repo: RepoInfo): Promise<Snapshot> {
    const { roots, isDefault } = await this.rootsFor(repo.id);
    const scannedAt = (this.d.now ?? (() => new Date()))();
    if (!(await this.d.tree.isCloneReady(repo.clonePath))) {
      const snap: Snapshot = {
        repoId: repo.id,
        status: 'not_ready',
        roots,
        rootsDefault: isDefault,
        scannedAt: null,
        docs: [],
      };
      this.snapshots.set(repo.id, snap);
      return snap;
    }
    const root = repo.clonePath!;
    const inRoots = compileRoots(roots);
    const entries = (await this.d.tree.listMarkdown(root))
      .filter((e) => inRoots(e.path))
      .sort((a, b) => a.path.localeCompare(b.path));

    const tokens = new Map<string, number | null>();
    for (let i = 0; i < entries.length; i += READ_BATCH) {
      await Promise.all(
        entries.slice(i, i + READ_BATCH).map(async (e) => {
          const key = `${repo.id}|${e.path}|${e.size}|${e.mtimeMs}`;
          if (this.tokenCache.has(key)) {
            tokens.set(e.path, this.tokenCache.get(key)!);
            return;
          }
          let value: number | null = null;
          if (e.size <= MAX_DOC_READ_BYTES) {
            const r = await this.d.tree.readText(root, e.path, MAX_DOC_READ_BYTES).catch(() => null);
            if (r?.kind === 'ok' && isProbablyText(r.text)) {
              value = this.d.countTokens(this.d.renderDoc({ path: e.path, text: r.text }));
            }
          }
          this.tokenCache.set(key, value);
          tokens.set(e.path, value);
        }),
      );
    }
    const committed = await this.committedPaths(repo, entries.map((e) => e.path));
    const snap: Snapshot = {
      repoId: repo.id,
      status: 'ready',
      roots,
      rootsDefault: isDefault,
      scannedAt,
      docs: entries.map((e) => {
        const t = tokens.get(e.path) ?? null;
        return {
          path: e.path,
          folder: docFolder(e.path),
          type: docType(e.path),
          tokens: t,
          readable: t !== null,
          uncommitted: committed ? !committed.has(e.path) : false,
        };
      }),
    };
    this.snapshots.set(repo.id, snap);
    return snap;
  }
}
