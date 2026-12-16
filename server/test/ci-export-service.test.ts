import { describe, it, expect, beforeEach } from 'vitest';
import { parseDocument } from 'yaml';
import { CiExportService } from '../src/modules/ci/application/ci-export.service.js';
import type {
  CiGitHub,
  CiInstallationsRepository,
  UpsertInstallation,
  YamlCodec,
} from '../src/modules/ci/domain/ports.js';
import type { AgentForExport, GhResult, Installation, InstallFailureReason } from '../src/modules/ci/domain/types.js';

const WS = 'ws1';
const agent: AgentForExport = {
  id: 'a1',
  name: 'Security Agent',
  version: 2,
  provider: 'openai',
  model: 'gpt-4.1',
  systemPrompt: 'Review.',
  strategy: 'auto',
  ciFailOn: 'critical',
  skills: [
    { name: 'Naming', body: '# naming' },
    { name: 'Errors', body: '# errors' },
  ],
};
const repo = { id: 'r1', fullName: 'acme/app', owner: 'acme', name: 'app', defaultBranch: 'main' };

const yaml: YamlCodec = {
  parseWithLines(text) {
    const doc = parseDocument(text);
    if (doc.errors.length) return { ok: false, line: 1, message: doc.errors[0]!.message };
    return { ok: true, value: doc.toJS(), lineOf: () => 1 };
  },
  stringify: (v) => JSON.stringify(v),
};

interface Calls {
  names: string[];
  commit: Parameters<CiGitHub['commitFiles']>[1][];
  opened: Parameters<CiGitHub['openPullRequest']>[1][];
}

function setup(over: { skills?: number; agent?: Partial<AgentForExport> } = {}) {
  const calls: Calls = { names: [], commit: [], opened: [] };
  const store: Installation[] = [];
  const gh = {
    info: { ok: true, value: { defaultBranch: 'develop', visibility: 'private' } } as GhResult<{
      defaultBranch: string;
      visibility: 'public' | 'private' | 'internal' | 'unknown';
    }>,
    commitFailure: null as InstallFailureReason | null,
    openPr: null as { url: string; number: number } | null,
    secrets: ['OPENROUTER_API_KEY'] as string[] | null,
    defaultFiles: { '.devdigest/agents': [] as string[], '.devdigest/skills': [] as string[] },
    manifests: {} as Record<string, string>,
  };
  const github: CiGitHub = {
    async getRepoInfo() {
      calls.names.push('getRepoInfo');
      return gh.info;
    },
    async findOpenPr() {
      calls.names.push('findOpenPr');
      return { ok: true, value: gh.openPr };
    },
    async openPullRequest(_r, p) {
      calls.names.push('openPullRequest');
      calls.opened.push(p);
      return { ok: true, value: { url: 'https://github.com/acme/app/pull/9', number: 9 } };
    },
    async commitFiles(_r, p) {
      calls.names.push('commitFiles');
      calls.commit.push(p);
      return gh.commitFailure ? { ok: false, reason: gh.commitFailure } : { ok: true, value: { branch: p.branch } };
    },
    async listActionsSecretNames() {
      calls.names.push('listActionsSecretNames');
      return gh.secrets;
    },
    async listDirectory(_r, path) {
      calls.names.push('listDirectory');
      const names = gh.defaultFiles[path as keyof typeof gh.defaultFiles] ?? [];
      return names.map((p) => ({ name: p.split('/').pop()!, path: p, type: 'file' as const }));
    },
    async readTextFile(_r, path) {
      calls.names.push('readTextFile');
      return gh.manifests[path] ?? null;
    },
    async getPullState() {
      return 'open';
    },
    async listWorkflowRuns() {
      return [];
    },
    async getRunJobUrl() {
      return null;
    },
    async readRunArtifactFile() {
      return { kind: 'missing' };
    },
  };
  const installs: CiInstallationsRepository = {
    async listForAgent(_w, id) {
      return store.filter((i) => i.agentId === id);
    },
    async listForWorkspace() {
      return store;
    },
    async listByRepo(_w, r) {
      return store.filter((i) => i.repo.toLowerCase() === r.toLowerCase());
    },
    async listSyncable() {
      return store;
    },
    async upsert(input: UpsertInstallation) {
      const i: Installation = {
        id: `i${store.length + 1}`,
        ...input,
        exportedAt: new Date(0),
        activatedAt: null,
        replacedByAgentId: null,
        lastSyncedAt: null,
        lastSyncError: null,
        lastRejectionReason: null,
        lastRejectionAt: null,
      };
      const idx = store.findIndex((s) => s.agentId === i.agentId && s.repo === i.repo);
      if (idx >= 0) store[idx] = i;
      else store.push(i);
      return i;
    },
    async update() {},
  };
  const skills = Array.from({ length: over.skills ?? agent.skills.length }, (_, n) => ({
    name: `skill ${n}`,
    body: `body ${n}`,
  }));
  const a: AgentForExport = { ...agent, ...over.agent, skills: over.skills === undefined ? agent.skills : skills };
  const svc = new CiExportService({
    installs,
    agents: {
      async get(_w, id) {
        return id === a.id ? a : null;
      },
      async names() {
        return new Map();
      },
    },
    repos: {
      async get(_w, id) {
        return id === repo.id ? repo : null;
      },
    },
    github,
    yaml,
    manifest: { render: (m) => `name: ${m.name}\nversion: ${m.version}\nmodel: ${m.model}\n` },
    zip: { zip: (files) => new TextEncoder().encode(JSON.stringify(files.map((f) => [f.path, Array.from(f.bytes)]))) },
    runner: { async read() { return { bytes: new Uint8Array([1, 2, 3]), version: '1.0.0', sizeBytes: 3 }; } },
    clock: { now: () => new Date('2026-01-01T00:00:00Z') },
  });
  return { svc, calls, gh, store };
}

const req = {
  repo_id: 'r1',
  triggers: ['opened' as const, 'synchronize' as const],
  post_as: 'github_review' as const,
  confirm_replace: false,
};

describe('CiExportService', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it('AC3/UT6 an unknown repo id is repo_not_found and nothing reaches GitHub', async () => {
    await expect(t.svc.target(WS, 'a1', 'nope')).rejects.toMatchObject({ code: 'repo_not_found' });
    await expect(t.svc.install(WS, 'a1', { ...req, repo_id: 'nope' })).rejects.toMatchObject({
      code: 'repo_not_found',
    });
    expect(t.calls.names).toEqual([]);
  });

  it('AC4/NFR3 preview with 20 skills makes 0 GitHub calls and returns 24 files', async () => {
    const big = setup({ skills: 20 });
    const out = await big.svc.preview(WS, 'a1', req);
    expect(out.files).toHaveLength(24);
    expect(big.calls.names).toEqual([]);
    const runner = out.files.find((f) => f.kind === 'runner')!;
    expect(runner).toMatchObject({ contents: null, size_bytes: 3, runner_version: '1.0.0' });
    expect(out.files.filter((f) => f.editable).map((f) => f.kind)).toEqual(['workflow']);
  });

  it('AC41 a model without an OpenRouter id blocks the export', async () => {
    const s = setup({ agent: { model: 'gpt-99' } });
    await expect(s.svc.preview(WS, 'a1', req)).rejects.toMatchObject({ code: 'ci_model_not_on_openrouter' });
  });

  it('AC13/E6 the PR targets the GitHub default branch with the fixed title', async () => {
    const out = await t.svc.install(WS, 'a1', req);
    expect(t.calls.commit[0]).toMatchObject({ branch: 'devdigest/ci', base: 'develop', resetToBase: true });
    expect(t.calls.opened[0]).toMatchObject({ title: 'Add DevDigest CI review', head: 'devdigest/ci', base: 'develop' });
    expect(out).toMatchObject({ pr_url: 'https://github.com/acme/app/pull/9', pr_number: 9, updated_existing_pr: false });
  });

  it('AC14/E5 an open devdigest/ci PR is reused, no second PR', async () => {
    t.gh.openPr = { url: 'https://github.com/acme/app/pull/4', number: 4 };
    const out = await t.svc.install(WS, 'a1', req);
    expect(t.calls.names).not.toContain('openPullRequest');
    expect(out).toMatchObject({ pr_number: 4, updated_existing_pr: true });
  });

  it.each<InstallFailureReason>(['no_token', 'workflow_permission', 'contents_permission', 'repo_unreachable', 'rate_limited'])(
    'AC15 failure %s -> ci_install_failed, installation not written',
    async (reason) => {
      t.gh.commitFailure = reason;
      await expect(t.svc.install(WS, 'a1', req)).rejects.toMatchObject({
        code: 'ci_install_failed',
        details: { reason },
      });
      expect(t.store).toHaveLength(0);
    },
  );

  it('AC15 a getRepoInfo failure surfaces its reason', async () => {
    t.gh.info = { ok: false, reason: 'no_token' };
    await expect(t.svc.install(WS, 'a1', req)).rejects.toMatchObject({ details: { reason: 'no_token' } });
  });

  it('AC16 the zip holds the same files as the PR commit, byte for byte', async () => {
    await t.svc.install(WS, 'a1', req);
    const z = await t.svc.zip(WS, 'a1', req);
    const entries = JSON.parse(new TextDecoder().decode(z.bytes)) as [string, number[]][];
    const committed = t.calls.commit[0]!.files;
    expect(entries.map((e) => e[0])).toEqual(committed.map((f) => f.path));
    entries.forEach(([, bytes], i) => {
      expect(new TextDecoder().decode(new Uint8Array(bytes))).toBe(committed[i]!.contents);
    });
    expect(z.fileName).toBe('devdigest-ci-app.zip');
  });

  it('AC17/AC37 a PR install stores pr_open with the exported version and choices; a zip stores manual', async () => {
    await t.svc.install(WS, 'a1', { ...req, triggers: ['reopened'] });
    expect(t.store[0]).toMatchObject({
      state: 'pr_open',
      exportedVersion: 2,
      exportedFailOn: 'critical',
      prNumber: 9,
      choices: { triggers: ['reopened'], post_as: 'github_review', install_method: 'pr', workflow_override: null },
    });
    await t.svc.zip(WS, 'a1', req);
    expect(t.store[0]).toMatchObject({ state: 'manual', prNumber: null });
  });

  it('AC42/E7 another agent needs confirmation; confirmed install deletes its files', async () => {
    t.store.push({
      id: 'x',
      workspaceId: WS,
      agentId: 'a2',
      repoId: 'r1',
      repo: 'acme/app',
      state: 'active',
      exportedVersion: 1,
      exportedFailOn: 'critical',
      exportedAgentName: 'Other Agent',
      choices: { triggers: ['opened'], post_as: 'none', install_method: 'pr', workflow_override: null },
      prNumber: null,
      prUrl: null,
      exportedAt: new Date(0),
      activatedAt: null,
      replacedByAgentId: null,
      ingestAfter: null,
      lastSyncedAt: null,
      lastSyncError: null,
      lastRejectionReason: null,
      lastRejectionAt: null,
    });
    t.gh.defaultFiles['.devdigest/agents'] = ['.devdigest/agents/other-agent.yaml'];
    t.gh.defaultFiles['.devdigest/skills'] = ['.devdigest/skills/old.md'];
    await expect(t.svc.install(WS, 'a1', req)).rejects.toMatchObject({ code: 'ci_replace_not_confirmed' });
    expect(t.calls.commit).toHaveLength(0);
    await t.svc.install(WS, 'a1', { ...req, confirm_replace: true });
    expect(t.calls.commit[0]!.deletePaths).toEqual([
      '.devdigest/agents/other-agent.yaml',
      '.devdigest/skills/old.md',
    ]);
  });

  it('AC42 a manifest of another agent on the default branch is found by name', async () => {
    t.gh.defaultFiles['.devdigest/agents'] = ['.devdigest/agents/x.yaml'];
    t.gh.manifests['.devdigest/agents/x.yaml'] = 'name: Foreign\n';
    const target = await t.svc.target(WS, 'a1', 'r1');
    expect(target.other_agent).toEqual({ name: 'Foreign', source: 'default_branch' });
  });

  it('UT4 an unsafe edited workflow is rejected with ci_workflow_unsafe', async () => {
    const wf = 'on:\n  pull_request_target:\n    types: [opened]\npermissions:\n  contents: read\njobs: {}\n';
    await expect(t.svc.install(WS, 'a1', { ...req, workflow: wf })).rejects.toMatchObject({
      code: 'ci_workflow_unsafe',
    });
    expect(t.calls.commit).toHaveLength(0);
  });

  it('AC44/E21 secret status comes from names only; null is unknown', async () => {
    expect((await t.svc.target(WS, 'a1', 'r1')).secrets.OPENROUTER_API_KEY).toBe('set');
    t.gh.secrets = ['OTHER'];
    expect((await t.svc.target(WS, 'a1', 'r1')).secrets.OPENROUTER_API_KEY).toBe('not_set');
    t.gh.secrets = null;
    expect((await t.svc.target(WS, 'a1', 'r1')).secrets.OPENROUTER_API_KEY).toBe('unknown');
  });

  it('AC48/E19 a public repo is reported public; AC46 the check name is returned', async () => {
    t.gh.info = { ok: true, value: { defaultBranch: 'main', visibility: 'public' } };
    const target = await t.svc.target(WS, 'a1', 'r1');
    expect(target.repo.visibility).toBe('public');
    expect(target.check_name).toBe('devdigest-review');
  });

  it('NFR1 target only lists secret names, never reads values', async () => {
    await t.svc.target(WS, 'a1', 'r1');
    expect(t.calls.names.filter((n) => /secret/i.test(n))).toEqual(['listActionsSecretNames']);
  });
});
