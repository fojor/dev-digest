import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ProjectContextService } from '../src/modules/project-context/application/project-context.service.js';
import type {
  CommitDocs,
  CommitRead,
  ContextRepository,
  OwnerLookup,
  RepoLookup,
  WorkingTreeDocs,
} from '../src/modules/project-context/domain/ports.js';
import type { EntryKind, RepoInfo } from '../src/modules/project-context/domain/types.js';
import { ContextDocExists } from '../src/modules/project-context/domain/errors.js';

const WS = 'ws1';
const REPO_A = 'repo-a';
const REPO_B = 'repo-b';

class FakeRepository implements ContextRepository {
  roots = new Map<string, string[]>();
  agents = new Map<string, string[]>();
  skills = new Map<string, string[]>();
  async getRoots(r: string) {
    return this.roots.get(r) ?? null;
  }
  async setRoots(_w: string, r: string, p: string[]) {
    this.roots.set(r, p);
  }
  async agentPaths(a: string, r: string) {
    return this.agents.get(`${a}|${r}`) ?? [];
  }
  async skillPaths(s: string, r: string) {
    return this.skills.get(`${s}|${r}`) ?? [];
  }
  async replaceAgentPaths(a: string, r: string, p: string[]) {
    this.agents.set(`${a}|${r}`, p);
  }
  async replaceSkillPaths(s: string, r: string, p: string[]) {
    this.skills.set(`${s}|${r}`, p);
  }
  async usedByCounts(r: string) {
    const out = new Map<string, { agents: number; skills: number }>();
    for (const [k, paths] of this.agents) {
      if (!k.endsWith(`|${r}`)) continue;
      for (const p of paths) {
        const c = out.get(p) ?? { agents: 0, skills: 0 };
        c.agents++;
        out.set(p, c);
      }
    }
    for (const [k, paths] of this.skills) {
      if (!k.endsWith(`|${r}`)) continue;
      for (const p of paths) {
        const c = out.get(p) ?? { agents: 0, skills: 0 };
        c.skills++;
        out.set(p, c);
      }
    }
    return out;
  }
}

class FakeTree implements WorkingTreeDocs {
  files = new Map<string, string>();
  ready = true;
  readDelayMs = 0;
  async isCloneReady() {
    return this.ready;
  }
  async listMarkdown() {
    return [...this.files].map(([path, t]) => ({ path, size: t.length, mtimeMs: 1 }));
  }
  async readText(_r: string, path: string) {
    if (this.readDelayMs) await new Promise((r) => setTimeout(r, this.readDelayMs));
    const t = this.files.get(path);
    return t === undefined ? ({ kind: 'missing' } as const) : ({ kind: 'ok', text: t } as const);
  }
  async writeText(_r: string, path: string, content: string, overwrite: boolean) {
    if (this.files.has(path) && !overwrite) throw new ContextDocExists();
    this.files.set(path, content);
  }
}

class FakeCommits implements CommitDocs {
  headFiles = new Map<string, string>();
  kinds: Record<string, EntryKind> | null = null; // override
  missingObject = 0; // number of calls to fail with null
  fetchHeadCalls = 0;
  entryKindsCalls = 0;
  readDelayMs = 0;
  committed = new Set<string>();
  async entryKinds(_r: unknown, _sha: string, paths: string[]) {
    this.entryKindsCalls++;
    if (this.missingObject > 0) {
      this.missingObject--;
      return null;
    }
    const out: Record<string, EntryKind> = {};
    for (const p of paths) {
      const k = this.kinds?.[p] ?? (this.headFiles.has(p) || this.committed.has(p) ? 'file' : undefined);
      if (k) out[p] = k;
    }
    return out;
  }
  async read(_r: unknown, _sha: string, path: string): Promise<CommitRead> {
    if (this.readDelayMs) await new Promise((r) => setTimeout(r, this.readDelayMs));
    const t = this.headFiles.get(path);
    return t === undefined ? { kind: 'missing' } : { kind: 'ok', text: t };
  }
  async fetchHead() {
    this.fetchHeadCalls++;
  }
  async headSha() {
    return 'a'.repeat(40);
  }
}

const render = (d: { path: string; text: string }) => `<<${d.path}>>${d.text}<</>>`;
const count = (t: string) => t.length;

let repo: FakeRepository;
let tree: FakeTree;
let commits: FakeCommits;
let svc: ProjectContextService;
let repos: Record<string, RepoInfo>;
let enabledSkills: { id: string; name: string }[];
let clock: Date;

beforeEach(() => {
  repo = new FakeRepository();
  tree = new FakeTree();
  commits = new FakeCommits();
  enabledSkills = [];
  clock = new Date('2026-01-01T00:00:00Z');
  repos = {
    [REPO_A]: { id: REPO_A, owner: 'o', name: 'a', clonePath: '/c/a' },
    [REPO_B]: { id: REPO_B, owner: 'o', name: 'b', clonePath: '/c/b' },
  };
  const repoLookup: RepoLookup = { get: async (_w, id) => repos[id] };
  const owners: OwnerLookup = {
    agentExists: async (_w, id) => id === 'ag1',
    skillExists: async (_w, id) => id.startsWith('sk'),
    enabledSkillsForAgent: async () => enabledSkills,
  };
  svc = new ProjectContextService({
    repo,
    repos: repoLookup,
    owners,
    tree,
    commits,
    countTokens: count,
    renderDoc: render,
    now: () => clock,
  });
});

describe('listing', () => {
  it('reports not_ready and leaves attachments untouched (AC38, E1)', async () => {
    repos[REPO_A] = { ...repos[REPO_A]!, clonePath: null };
    tree.ready = false;
    repo.agents.set(`ag1|${REPO_A}`, ['docs/a.md']);
    const l = await svc.listing(WS, REPO_A);
    expect(l.status).toBe('not_ready');
    expect(l.docs).toEqual([]);
    expect(repo.agents.get(`ag1|${REPO_A}`)).toEqual(['docs/a.md']);
  });

  it('lists hidden and root-level docs with default roots and tokens equal to the render (AC1, AC10, NFR3)', async () => {
    tree.files.set('README.md', 'hi');
    tree.files.set('.devdigest/specs/x.md', 'yo');
    const l = await svc.listing(WS, REPO_A);
    expect(l.rootsDefault).toBe(true);
    expect(l.docs.map((d) => d.path)).toEqual(['.devdigest/specs/x.md', 'README.md']);
    const readme = l.docs.find((d) => d.path === 'README.md')!;
    expect(readme.tokens).toBe(count(render({ path: 'README.md', text: 'hi' })));
    expect(l.docs[0]!.type).toBe('specs');
  });

  it('counts used_by (AC4)', async () => {
    tree.files.set('docs/a.md', 'x');
    repo.agents.set(`ag1|${REPO_A}`, ['docs/a.md']);
    repo.agents.set(`ag2|${REPO_A}`, ['docs/a.md']);
    repo.skills.set(`sk1|${REPO_A}`, ['docs/a.md']);
    const l = await svc.listing(WS, REPO_A);
    expect(l.docs[0]!.usedBy).toEqual({ agents: 2, skills: 1 });
  });

  it('marks paths absent at HEAD as uncommitted (AC16, E5)', async () => {
    tree.files.set('a.md', 'x');
    tree.files.set('b.md', 'y');
    commits.committed.add('a.md');
    const l = await svc.listing(WS, REPO_A);
    expect(l.docs.map((d) => [d.path, d.uncommitted])).toEqual([
      ['a.md', false],
      ['b.md', true],
    ]);
  });

  it('refresh picks up a new file and updates scannedAt (AC7, AC8)', async () => {
    tree.files.set('a.md', 'x');
    const first = await svc.listing(WS, REPO_A);
    tree.files.set('b.md', 'y');
    clock = new Date('2026-01-02T00:00:00Z');
    expect((await svc.listing(WS, REPO_A)).docs).toHaveLength(1);
    const second = await svc.refresh(WS, REPO_A);
    expect(second.docs).toHaveLength(2);
    expect(second.scannedAt!.getTime()).toBeGreaterThan(first.scannedAt!.getTime());
  });

  it('flags unreadable (binary) docs without tokens (E13)', async () => {
    tree.files.set('a.md', 'a\0b');
    const l = await svc.listing(WS, REPO_A);
    expect(l.docs[0]).toMatchObject({ readable: false, tokens: null });
  });
});

describe('roots (AC9, AC11)', () => {
  it('rejects an invalid list with the index and keeps the stored roots', async () => {
    await svc.setRoots(WS, REPO_A, ['docs/**/*.md']);
    await expect(svc.setRoots(WS, REPO_A, ['ok/*.md', '../x'])).rejects.toMatchObject({
      code: 'invalid_context_roots',
      details: { index: 1, pattern: '../x', reason: 'parent_segment' },
    });
    expect(repo.roots.get(REPO_A)).toEqual(['docs/**/*.md']);
    await expect(svc.setRoots(WS, REPO_A, [])).rejects.toMatchObject({ code: 'invalid_context_roots' });
  });

  it('narrows the listing', async () => {
    tree.files.set('docs/a.md', 'x');
    tree.files.set('src/b.md', 'y');
    const l = await svc.setRoots(WS, REPO_A, ['docs/**/*.md']);
    expect(l.docs.map((d) => d.path)).toEqual(['docs/a.md']);
    expect(l.rootsDefault).toBe(false);
  });
});

describe('createDoc (AC12-AC15, NFR6)', () => {
  it('writes, then refuses an existing path unless overwrite', async () => {
    const doc = await svc.createDoc(WS, REPO_A, { folder: 'docs', name: 'n.md', content: 'x' });
    expect(doc.path).toBe('docs/n.md');
    await expect(svc.createDoc(WS, REPO_A, { folder: 'docs', name: 'n.md', content: 'y' })).rejects.toMatchObject({
      code: 'context_doc_exists',
    });
    await svc.createDoc(WS, REPO_A, { folder: 'docs', name: 'n.md', content: 'y', overwrite: true });
    expect(tree.files.get('docs/n.md')).toBe('y');
  });

  it('rejects non-md, outside roots and oversize', async () => {
    await expect(svc.createDoc(WS, REPO_A, { folder: '', name: 'a.txt', content: '' })).rejects.toMatchObject({
      code: 'context_path_rejected',
      details: { reason: 'not_md' },
    });
    await svc.setRoots(WS, REPO_A, ['docs/**/*.md']);
    await expect(svc.createDoc(WS, REPO_A, { folder: 'src', name: 'a.md', content: '' })).rejects.toMatchObject({
      details: { reason: 'outside_roots' },
    });
    await expect(svc.createDoc(WS, REPO_A, { folder: 'docs', name: '../a.md', content: '' })).rejects.toMatchObject({
      details: { reason: 'unsafe_path' },
    });
    await expect(
      svc.createDoc(WS, REPO_A, { folder: 'docs', name: 'big.md', content: 'x'.repeat(1_048_577) }),
    ).rejects.toMatchObject({ code: 'context_doc_too_large', details: { limit_bytes: 1_048_576 } });
  });

  it('refuses when the clone is not ready', async () => {
    tree.ready = false;
    await expect(svc.createDoc(WS, REPO_A, { folder: '', name: 'a.md', content: '' })).rejects.toMatchObject({
      code: 'context_repo_not_ready',
    });
  });
});

describe('attachments', () => {
  it('keeps attachments per repo (AC18, E2) and last write wins (E10)', async () => {
    tree.files.set('a.md', 'x');
    tree.files.set('b.md', 'y');
    await svc.setAgentContext(WS, 'ag1', REPO_A, ['a.md', 'b.md']);
    const second = await svc.setAgentContext(WS, 'ag1', REPO_A, ['b.md', 'a.md', 'a.md']);
    expect(second.attached.map((a) => a.path)).toEqual(['b.md', 'a.md']);
    expect((await svc.agentContext(WS, 'ag1', REPO_B)).attached).toEqual([]);
  });

  it('inherits from enabled skills only, deduped against own (AC21, AC28, E15)', async () => {
    tree.files.set('a.md', 'x');
    tree.files.set('s.md', 'y');
    enabledSkills = [{ id: 'sk1', name: 'Security' }];
    repo.skills.set(`sk1|${REPO_A}`, ['a.md', 's.md']);
    repo.skills.set(`sk2|${REPO_A}`, ['other.md']); // not enabled for the agent
    await svc.setAgentContext(WS, 'ag1', REPO_A, ['a.md']);
    const ctx = await svc.agentContext(WS, 'ag1', REPO_A);
    expect(ctx.inherited).toEqual([{ path: 's.md', state: 'ok', skillId: 'sk1', skillName: 'Security' }]);
  });

  it('reports states (E8) and 404s', async () => {
    tree.files.set('docs/a.md', 'x');
    await svc.setRoots(WS, REPO_A, ['docs/**/*.md']);
    const ctx = await svc.setSkillContext(WS, 'sk1', REPO_A, ['docs/a.md', 'src/b.md', 'docs/gone.md']);
    expect(ctx.attached.map((a) => a.state)).toEqual(['ok', 'outside_roots', 'missing']);
    await expect(svc.agentContext(WS, 'nope', REPO_A)).rejects.toMatchObject({ code: 'agent_not_found' });
    await expect(svc.skillContext(WS, 'zzz', REPO_A)).rejects.toMatchObject({ code: 'skill_not_found' });
    await expect(svc.agentContext(WS, 'ag1', 'missing-repo')).rejects.toMatchObject({ code: 'repo_not_found' });
  });
});

describe('resolveForRun', () => {
  const input = {
    workspaceId: WS,
    agentId: 'ag1',
    repoId: REPO_A,
    repo: { owner: 'o', name: 'a' },
    prNumber: 7,
    headSha: 'b'.repeat(40),
  };

  it('orders own before skill docs, each once, and records every skip reason (AC29, AC30, E4, E8, E12, E13)', async () => {
    enabledSkills = [{ id: 'sk1', name: 'Sec' }];
    repo.agents.set(`ag1|${REPO_A}`, ['own.md', 'gone.md', 'link.md', 'bin.md', '../bad.md']);
    repo.skills.set(`sk1|${REPO_A}`, ['own.md', 'skill.md']);
    await svc.setRoots(WS, REPO_A, ['**/*.md']);
    commits.headFiles.set('own.md', 'O');
    commits.headFiles.set('skill.md', 'S');
    commits.headFiles.set('bin.md', 'a\0b');
    commits.kinds = { 'link.md': 'symlink' };
    const r = await svc.resolveForRun(input);
    expect(r.docs.map((d) => [d.path, d.origin, d.skillName])).toEqual([
      ['own.md', 'agent', null],
      ['skill.md', 'skill', 'Sec'],
    ]);
    expect(Object.fromEntries(r.skipped.map((s) => [s.path, s.reason]))).toEqual({
      'gone.md': 'not_found',
      'link.md': 'not_regular_file',
      'bin.md': 'not_text',
      '../bad.md': 'invalid_path',
    });
  });

  it('skips paths outside the roots', async () => {
    await svc.setRoots(WS, REPO_A, ['docs/**/*.md']);
    repo.agents.set(`ag1|${REPO_A}`, ['src/a.md']);
    const r = await svc.resolveForRun(input);
    expect(r.skipped).toMatchObject([{ path: 'src/a.md', reason: 'outside_roots' }]);
  });

  it('fetches the PR head once when the commit is missing, then succeeds', async () => {
    repo.agents.set(`ag1|${REPO_A}`, ['a.md']);
    commits.headFiles.set('a.md', 'A');
    commits.missingObject = 1;
    const r = await svc.resolveForRun(input);
    expect(commits.fetchHeadCalls).toBe(1);
    expect(r.docs).toHaveLength(1);
  });

  it('skips everything as head_unavailable when the commit stays missing', async () => {
    repo.agents.set(`ag1|${REPO_A}`, ['a.md']);
    commits.missingObject = 5;
    const r = await svc.resolveForRun(input);
    expect(r.docs).toEqual([]);
    expect(r.skipped[0]!.reason).toBe('head_unavailable');
  });

  it('reads 20 docs concurrently with one entryKinds call (NFR4)', async () => {
    const paths = Array.from({ length: 20 }, (_, i) => `d${i}.md`);
    repo.agents.set(`ag1|${REPO_A}`, paths);
    for (const p of paths) commits.headFiles.set(p, 'x');
    commits.readDelayMs = 20;
    const t0 = Date.now();
    const r = await svc.resolveForRun(input);
    expect(Date.now() - t0).toBeLessThan(300);
    expect(r.docs).toHaveLength(20);
    expect(commits.entryKindsCalls).toBe(1);
  });

  it('returns nothing when nothing is attached', async () => {
    const spy = vi.spyOn(commits, 'entryKinds');
    expect(await svc.resolveForRun(input)).toEqual({ docs: [], skipped: [] });
    expect(spy).not.toHaveBeenCalled();
  });
});
